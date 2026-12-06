# Bengaluru ward and department readiness

Reviewed 6 December 2026. **Approval blocked.** The reviewed government notifications are boundary authority references. Neither downloaded machine-readable file is verified as the controlling, complete, licensed government geometry. Both failed the offline geometry gate. No staging or production boundary set, department or routing rule was imported, approved or activated.

## Boundary provenance

| Candidate | Publication, coverage and CRS | Licence and decision |
| --- | --- | --- |
| Karnataka Urban Development Department Gazette and GBA map index | Final delimitation notifications dated 19 November 2025 are the legal comparison baseline for the five corporations. The GBA map index points to city corporation materials. The reviewed notices and schedules establish ward descriptions and identifiers. Their publication does not establish the CRS or revision of any separate polygon export. | No artifact-specific polygon reuse grant was found in the reviewed materials. Use the notices to reconcile extent, identifiers and amendments. [Government map index](https://bbmp.gov.in/maps/) · [GBA delimitation portal](https://gba.karnataka.gov.in/gba-corporations-delimitation-2025/) · [Central Gazette copy](https://data.opencity.in/dataset/863209cb-4ced-4f51-b5c5-156939c50922/resource/45c000b0-5f95-47c4-b475-98fb9369b0b2/download/c1417295-c4ba-480b-9d2c-d9ea02e30a60.pdf) · [East final Gazette copy](https://data.opencity.in/dataset/0e306495-0031-43b9-b7cb-e30ba37ce595/resource/6c3b4be2-0462-4c13-b087-b457f166130b/download/bcc-east-udd-290-bbs-2025-dated-19-11-2025.pdf) · [South final Gazette copy](https://data.opencity.in/dataset/0e306495-0031-43b9-b7cb-e30ba37ce595/resource/fabca1e3-1a87-4f17-beb5-d8558acabb8d/download/bcc-south-udd-293-bbs-2025-dated-19-11-2025.pdf) · [West final Gazette copy](https://data.opencity.in/dataset/863209cb-4ced-4f51-b5c5-156939c50922/resource/9dbce9e3-f896-41ec-b3c5-07ce3c82a574/download/2b432304-b4d0-471e-b4b1-e956eb969268.pdf). |
| Corrigenda | The 1 December 2025 Central corrigendum references UDD 289 BBS 2025. North and West corrigenda also explicitly reference their final November notices. The Central and North 7 March 2026 reservation notices cross-reference delimitation and amendments. Reservations serve a different purpose from polygon delimitation. The amendment review for all five corporations remains incomplete. | Treat these government documents as legal comparisons. Reconcile changes by corporation and ward against the original official text. [Central corrigendum](https://data.opencity.in/dataset/863209cb-4ced-4f51-b5c5-156939c50922/resource/775deee6-b5bc-448a-9eb7-e990ac009a04/download/9478.pdf) · [North corrigendum](https://data.opencity.in/dataset/863209cb-4ced-4f51-b5c5-156939c50922/resource/23f4e8ed-a929-408b-9a8d-cb224e842cf9/download/9480.pdf) · [West corrigendum](https://data.opencity.in/dataset/863209cb-4ced-4f51-b5c5-156939c50922/resource/ac7560db-626f-4c49-90c2-2e278685e8ea/download/9482.pdf) · [Central reservation Gazette copy](https://egazette.servantsofknowledge.in/details/in.gazette.karnataka_eo.2026-03-07.10019/) · [North reservation Gazette copy](https://egazette.servantsofknowledge.in/details/in.gazette.karnataka_eo.2026-03-07.10022/). |
| OpenCity KML | The catalog distinguishes the November final release and December 2025 artifact. The December download returned HTTP 403 from the direct catalog endpoint in this review, so its bytes, coordinates and amendment coverage could not be checked directly. | The CKAN catalog labels the dataset **Other (Public Domain)**. Request producer confirmation that the label covers the exact December artifact, internal routing use, and redistribution of derivatives. [Catalog](https://data.opencity.in/dataset/gba-wards-delimitation-2025) · [December resource](https://data.opencity.in/dataset/gba-wards-delimitation-2025/resource/9013d656-8051-4e2d-9648-46efd0d86d3d). |
| Civic Data Commons GeoJSON | The downloaded bytes identify the December 2025 OpenCity KML as upstream and carry `source_updated: 2025-12`. This is a community-derived export of the five corporations. It has no legacy CRS field, and its GeoJSON coordinates fit longitude/latitude WGS84 and the review envelope. | The publisher separately describes wiki and code licences. The GeoJSON contains no artifact-specific grant. The upstream KML could not be checked against its derivative. [Publisher API reference](https://data.kaun.city/about/api/) · [Downloaded GeoJSON endpoint](https://kaun.city/bengaluru-gba-369.geojson). |
| ArcGIS GBA Wards Final, layer 6 | Hosted item created **17 August 2026 UTC**, a portal timestamp rather than a government publication or effective date. Item owner is `geoanalytics_worldresources`. Its 369 features cover five corporations. Service metadata and the export declare EPSG:4326. The feature IDs reference `ward_369_final` but that does not establish the official producer or the legal revision. | Item licence and attribution fields were blank. Treat it as a third-party comparison layer until the authority confirms its chain of custody and use terms. [ArcGIS item metadata](https://www.arcgis.com/sharing/rest/content/items/180e0cdbbb9348749833e959d669e352?f=pjson) · [Feature layer](https://services.arcgis.com/hBEMHCkbQdfV906F/ArcGIS/rest/services/GBA_Wards_Final/FeatureServer/6) · [Downloaded GeoJSON query](https://services.arcgis.com/hBEMHCkbQdfV906F/ArcGIS/rest/services/GBA_Wards_Final/FeatureServer/6/query?where=1%3D1&outFields=*&outSR=4326&f=geojson). |

An official map index and a legal notification are authoritative references for reconciliation. A machine-readable export still needs a pinned version, its documented CRS and axis order, licence evidence, and confirmation that the applicable corrections are reflected in its geometry. A footprint check against an independent authoritative polygon is still missing. Historical BBMP schemes with 198, 225 or 243 wards must not be crosswalked by ward number alone.

## Measured validation

| Metric | Civic Data Commons | ArcGIS layer 6 |
| --- | ---: | ---: |
| Ward count | 369 | 369 |
| Central / East / North / South / West | 63 / 50 / 72 / 72 / 112 | 63 / 50 / 72 / 72 / 112 |
| Duplicate corporation/ward keys | 0 | 0 |
| Invalid or outside screening envelope | 8 | 1 |
| Positive-area overlaps between valid shapes | 0 | 3 |
| Geometry gate | Failed | Failed |
| Raw SHA-256 | `3557a40fc55f05685d0ee103c6dbc4c9e5e6141cac2da58485711c87d09598c1` | `aca2bc9386ff700f9db7ddc93397525fb2e0f518a040b58045a12f4e42db959c` |

The two candidates have identical corporation/ward key sets. After trimming both and removing a matching ward-number prefix in ArcGIS names, 13 names still differ. All 361 pairs with valid geometry on both sides fail exact topological equality. This comparison uses no tolerance, so it does not establish 361 material boundary changes. Extents are approximately 77.45988–77.78406°E and 12.83349–13.14262°N for both. The Civic Data Commons failures include Central 27, South 7, 20, 24, 43 and 61, and West 20 and 96. ArcGIS West 20 also has a ring self-intersection. The overlap metric excludes invalid features, so a zero does not clear the invalid dataset. No geometry was repaired, and no authoritative gap or coverage parity claim can be made from the available data.

## Department ownership evidence

| CivicLens category | Evidence and remaining blocker |
| --- | --- |
| Potholes | BBMP's Fix My Street describes ward-official intake. GBA's draft road project material distinguishes asset ownership and maintenance duties. Obtain the current corporation-specific roads maintenance roster and network exclusions for national, state, development-authority and other assets. [BBMP Fix My Street](https://site.bbmp.gov.in/departmentwebsites/BBMPIT/fms.html) · [GBA draft road document](https://gba.karnataka.gov.in/csr/model2.pdf#page=3). |
| Garbage accumulation | The government-operated SWM portal identifies a solid waste department and grievance intake. The state SWM strategy describes referral to the appropriate urban local body and ward officer. Obtain the current agency or contractor scope and service catchments after the corporation transition. [Municipal SWM portal](https://apps.bbmpgov.in/SWM/Home/Forms/Publicaboutus.aspx?Page=Contact) · [Karnataka SWM strategy filed with NGT](https://www.greentribunal.gov.in/sites/default/files/news_updates/AFFIDAVIT%20BY%20STATE%20OF%20KARNATAKA%20IN%20OA%20NO.%20606%20of%202018%20%28COMPLIANCE%20OF%20SOLID%20WASTE%20MANAGEMENT%20RULES%2C%202016%29.pdf#page=197). |
| Broken streetlight | BBMP confirms municipal intake for streetlight complaints. An intake channel does not establish ownership of a particular pole, feeder or private installation. Require the current streetlight asset register and maintenance roster or a verified local handoff rule. [BBMP Public Relations complaint guidance](https://site.bbmp.gov.in/departmentwebsites/PRO/objectives.html). |
| Water leakage | BWSSB offers grievance intake and publishes service subdivisions. A civic ward is not a substitute for a BWSSB service subdivision or asset owner. Require the current subdivision network or an approved manual referral rule, and distinguish public mains from private, storm-water or sewer assets. [BWSSB grievance portal](https://owcv2.bwssb.gov.in/consumer/) · [BWSSB subdivision notice](https://www.bwssb.gov.in/images/upload/pdfs/Water_Adhalath-every_Thursday%20.pdf#page=5). |

## Reproduce validation and approve a future dataset

1. A data steward obtains the authoritative source package and correspondences. Preserve the original bytes and record source URL, publisher and contact, publication and effective dates, amendment scope, original CRS and axis order, conversion command and version, exact original and normalized SHA-256, expected ward totals, independent footprint, and licence evidence. Record separate permission for internal routing and public redistribution. If any of these gates fail, keep the candidate in review.
2. Run the local validator on a reviewed longitude/latitude WGS84 GeoJSON and a profile built from independently verified counts and extent. The committed candidate profiles use a **screening** envelope only. The validator checks keys, counts, dimensionality, bounds, validity, and topology, and can compare another export. It never connects to Supabase or approves data. The demo run passes with two valid adjacent polygons. Preserve the existing [demo fixture](../tests/fixtures/demo-wards.geojson).

   ```powershell
   node scripts/validate-wards.mjs tests/fixtures/demo-wards.geojson tests/fixtures/demo-wards-profile.json
   node scripts/validate-wards.mjs candidate.geojson candidate-profile.json comparison.geojson comparison-profile.json
   ```

   To write a new normalized file for a candidate that passes, set `CIVICLENS_NORMALIZED_WARDS_OUTPUT` to a new local path. The script normalizes field names and removes an accepted legacy collection CRS declaration. It does not reproject, snap, or repair. Independently compare the union with the authoritative footprint, review gaps and amended segments, and run point-in-polygon spot checks. Require documented approval for each proposed geometric correction.
3. In the **staging** SQL Editor or a parameterized SQL client, a database operator creates a draft row in `civic_issue.ward_boundary_sets` with the pinned source URL, source digest in `artifact_sha256`, licence reference, `published_on`, `effective_date`, and `coverage_description`. Keep `active=false` and `approved_at=null`. Bind the normalized JSON as the second argument of `civic_issue.import_ward_features(draft_id, collection)`. Run `civic_issue.inspect_ward_boundaries(draft_id)` and reconcile feature counts and topology with the offline report. Keep synthetic records labeled `demonstration=true` and outside the operational deployment.
4. Obtain explicit sign-off from the data steward and authorized operator for the pinned digest and target project. Record who approved it and when. Call `civic_issue.approve_ward_boundaries(draft_id, expected_count, west, south, east, north)` only after the legal, licensing and geometry checks pass. It validates geometry readiness and stamps approval, while leaving activation as a separate operation. Approve scoped departmental rules only where asset or service ownership is documented. Unverified wards, assets, or departments go to manual triage.
5. Activate only after staging verification and explicit approval to switch the selected project. Use a single transaction, lock the boundary catalog, select the expected approved row by UUID and digest, and raise an error if it is demonstrative, missing, unapproved or not yet effective. Deactivate the previously active set, activate exactly the selected row, assert one row was updated, and commit. Retain historical versions. Run inside, edge, outside and each verified category check. To roll back, repeat the transactional switch to the prior approved version. Public redistribution requires its own approval and does not follow from routing activation.

   Run this template only after verifying the project in the dashboard and receiving approval for the exact source digest. None of the candidates above qualifies.

   ```sql
   begin;
   lock table civic_issue.ward_boundary_sets in share row exclusive mode;
   do $$
   declare
     target uuid := 'REPLACE_WITH_APPROVED_WARD_SET_UUID';
     digest text := 'REPLACE_WITH_APPROVED_SOURCE_SHA256';
     changed integer;
   begin
     if not exists (
       select 1 from civic_issue.ward_boundary_sets
       where id = target and artifact_sha256 = digest
         and not demonstration and approved_at <= now()
         and effective_date <= (now() at time zone 'Asia/Kolkata')::date
     ) then raise exception 'The approved boundary set is unavailable for activation'; end if;
     update civic_issue.ward_boundary_sets set active = false where active and id <> target;
     update civic_issue.ward_boundary_sets set active = true where id = target and artifact_sha256 = digest;
     get diagnostics changed = row_count;
     if changed <> 1 then raise exception 'Expected exactly one active target'; end if;
   end $$;
   commit;
   ```
