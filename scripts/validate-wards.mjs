import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";

const [sourcePath, profilePath, comparisonPath, comparisonProfilePath] = process.argv.slice(2);
const outputPath = process.env.CIVICLENS_NORMALIZED_WARDS_OUTPUT;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function inspect(db, dataset, source, profileFile) {
  const raw = await readFile(source);
  if (raw.length > 50_000_000) throw new Error("Boundary artifact exceeds 50 MB");
  const collection = JSON.parse(raw);
  const profile = JSON.parse(await readFile(profileFile, "utf8"));
  const { bounds, fields, expectedCounts } = profile;
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)
    || bounds[0] < -180 || bounds[1] < -90 || bounds[2] > 180 || bounds[3] > 90
    || bounds[0] >= bounds[2] || bounds[1] >= bounds[3]
    || !fields || !["corporation", "number", "name"].every((k) => typeof fields[k] === "string")
    || !expectedCounts || !Object.keys(expectedCounts).length
    || !Object.values(expectedCounts).every((n) => Number.isInteger(n) && n > 0)) {
    throw new Error("Provide an independent bounds, expectedCounts and fields profile");
  }
  if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)
    || collection.features.length < 1 || collection.features.length > 2000) throw new Error("Expected 1–2000 GeoJSON features");
  const crs = collection.crs?.properties?.name;
  if (Object.hasOwn(collection, "crs") && (collection.crs?.type !== "name"
    || !["EPSG:4326", "urn:ogc:def:crs:OGC:1.3:CRS84"].includes(crs))) throw new Error("Unrecognized CRS");

  const features = collection.features.map((feature, index) => {
    if (feature?.type !== "Feature" || !["Polygon", "MultiPolygon"].includes(feature.geometry?.type)
      || Object.hasOwn(feature, "crs") || Object.hasOwn(feature.geometry, "crs")) {
      throw new Error("Unsupported geometry or nested CRS at feature " + (index + 1));
    }
    const properties = {};
    for (const [output, input] of Object.entries({
      corporation_code: fields.corporation, ward_number: fields.number, name: fields.name,
    })) {
      const value = feature.properties?.[input];
      if ((typeof value !== "string" && !(output === "ward_number" && Number.isInteger(value))) || !String(value).trim()) {
        throw new Error("Missing ward identifier or name at feature " + (index + 1));
      }
      properties[output] = String(value).trim();
    }
    if (profile.stripMatchingNumberPrefix) {
      const prefix = properties.ward_number + " - ";
      if (properties.name.startsWith(prefix)) properties.name = properties.name.slice(prefix.length).trim();
      if (!properties.name) throw new Error("Missing ward name after prefix normalization");
    }
    const geometry = { type: feature.geometry.type, coordinates: feature.geometry.coordinates };
    return { type: "Feature", properties, geometry };
  });
  const normalized = JSON.stringify({ type: "FeatureCollection", features }) + "\n";
  await db.query(`
    insert into polygons (dataset, corporation, ward, name, shape)
    select $1::integer, f#>>'{properties,corporation_code}', f#>>'{properties,ward_number}', f#>>'{properties,name}',
      st_geomfromgeojson(f->'geometry')
    from jsonb_array_elements($2::jsonb->'features') f
  `, [dataset, normalized]);

  const [counts, invalid, overlaps, extent, duplicates] = await Promise.all([
    db.query("select corporation,count(*)::int as count from polygons where dataset=$1 group by corporation order by corporation", [dataset]),
    db.query(`select corporation,ward,case when st_isempty(shape) then 'Empty geometry'
      when not st_isvalid(shape) then st_isvalidreason(shape)
      when st_srid(shape)<>4326 or st_ndims(shape)<>2 then 'Expected two-dimensional WGS84'
      else 'Outside expected envelope' end as detail from polygons where dataset=$1 and
      (st_isempty(shape) or not st_isvalid(shape) or st_srid(shape)<>4326 or st_ndims(shape)<>2
      or not (shape @ st_makeenvelope($2,$3,$4,$5,4326))) order by corporation,ward`, [dataset, ...bounds]),
    db.query(`select count(*)::int as pairs from polygons a join polygons b
      on a.dataset=b.dataset and a.id<b.id and a.shape && b.shape
      where a.dataset=$1 and case when st_isvalid(a.shape) and st_isvalid(b.shape)
        then st_relate(a.shape,b.shape,'2********') else false end`, [dataset]),
    db.query("select st_extent(shape)::text as extent from polygons where dataset=$1", [dataset]),
    db.query("select corporation,ward from polygons where dataset=$1 group by corporation,ward having count(*)>1", [dataset]),
  ]);
  const actual = Object.fromEntries(counts.rows.map(({ corporation, count }) => [corporation, count]));
  const countsMatch = Object.keys(actual).length === Object.keys(expectedCounts).length
    && Object.entries(expectedCounts).every(([key, count]) => actual[key] === count);
  return { normalized, result: {
    sourceSha256: sha256(raw), normalizedSha256: sha256(normalized),
    coordinateDeclaration: crs ?? "GeoJSON default longitude/latitude WGS84",
    counts: actual, countsMatch, extent: extent.rows[0].extent,
    invalidOrOutOfBounds: invalid.rows.length, examples: invalid.rows.slice(0, 8),
    duplicateKeys: duplicates.rows.length, overlappingPairs: overlaps.rows[0].pairs,
    passesGeometryGate: countsMatch && !invalid.rows.length && !duplicates.rows.length && !overlaps.rows[0].pairs,
  } };
}

if (!sourcePath || !profilePath || Boolean(comparisonPath) !== Boolean(comparisonProfilePath)) {
  console.error("Usage: node scripts/validate-wards.mjs <geojson> <profile.json> [<other.geojson> <other-profile.json>]");
  process.exitCode = 1;
} else {
  const db = new PGlite({ extensions: { postgis } });
  try {
    await db.exec(`create extension postgis;
      create table polygons (id bigint generated always as identity, dataset int, corporation text, ward text, name text, shape geometry);
      create index on polygons using gist (shape);`);
    const first = await inspect(db, 1, sourcePath, profilePath);
    const second = comparisonPath ? await inspect(db, 2, comparisonPath, comparisonProfilePath) : null;
    const report = { candidate: first.result, status: "review only; no hosted connection" };
    if (second) {
      report.comparisonCandidate = second.result;
      if (!first.result.duplicateKeys && !second.result.duplicateKeys) {
        const { rows } = await db.query(`
          select count(*) filter (where a.id is null)::int as only_second,
            count(*) filter (where b.id is null)::int as only_first,
            count(*) filter (where a.name <> b.name)::int as name_differences,
            count(*) filter (where case when st_isvalid(a.shape) and st_isvalid(b.shape)
              then not st_equals(a.shape,b.shape) else false end)::int as nonidentical_valid_geometries
          from (select * from polygons where dataset=1) a
          full join (select * from polygons where dataset=2) b using (corporation,ward)`);
        report.comparison = rows[0];
      }
    }
    console.log(JSON.stringify(report, null, 2));
    if (!first.result.passesGeometryGate || (second && !second.result.passesGeometryGate)) process.exitCode = 1;
    if (outputPath && first.result.passesGeometryGate) await writeFile(outputPath, first.normalized, { flag: "wx" });
  } catch (error) {
    console.error("Boundary validation stopped: " + error.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
