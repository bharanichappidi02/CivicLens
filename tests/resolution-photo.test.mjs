import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { reencodePhoto, storeSanitizedReportPhoto } from "../src/lib/reports/sanitize-photo.mjs";

test("resolution photos discard GPS EXIF and preserve display orientation", async () => {
  const original = await sharp({
    create: { width: 12, height: 24, channels: 3, background: "green" },
  }).jpeg().withMetadata({ orientation: 6 }).withExifMerge({
    IFD0: { Artist: "Synthetic staff identity" },
    IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 34/1 56/1" },
  }).toBuffer();
  const sourceMetadata = await sharp(original).metadata();
  assert.ok(sourceMetadata.exif?.includes(Buffer.from("Synthetic staff identity")));
  assert.ok(sourceMetadata.exif.includes(Buffer.from([0x25, 0x88]))
    || sourceMetadata.exif.includes(Buffer.from([0x88, 0x25])));
  assert.equal(sourceMetadata.orientation, 6);
  const photo = await reencodePhoto(original);
  assert.ok(photo);
  const metadata = await sharp(photo).metadata();
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.width, 24);
  assert.equal(metadata.height, 12);
  assert.equal(await reencodePhoto(Buffer.from("invalid image")), null);
});

test("permanent report upload decodes, strips metadata and preserves orientation", async () => {
  const photo = await sharp({
    create: { width: 12, height: 24, channels: 3, background: "green" },
  }).jpeg().withMetadata({ orientation: 6 }).withExifMerge({
    IFD0: { Artist: "Synthetic fixture" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 34/1 56/1" },
  }).toBuffer();
  const result = await storeSanitizedReportPhoto(photo, 5 * 1024 * 1024, async (stored) => {
    const metadata = await sharp(stored).metadata();
    assert.equal(metadata.exif, undefined);
    assert.equal(metadata.xmp, undefined);
    assert.equal(metadata.width, 24);
    assert.equal(metadata.height, 12);
    return true;
  });
  assert.equal(result, "uploaded");
});

test("permanent report upload rejects bad content and byte or pixel overflow", async () => {
  const maxBytes = 5 * 1024 * 1024;
  const oversizedPixels = await sharp({
    create: { width: 6400, height: 6400, channels: 3, background: "green" },
  }).jpeg().toBuffer();
  const upload = async () => assert.fail("Invalid photo reached Storage");
  for (const input of [Buffer.from([0xff, 0xd8, 0xff, 0x00]), Buffer.alloc(maxBytes + 1), oversizedPixels]) {
    assert.equal(await storeSanitizedReportPhoto(input, maxBytes, upload), "invalid");
  }
});

test("permanent report upload reports Storage failures", async () => {
  const photo = await sharp({
    create: { width: 12, height: 24, channels: 3, background: "green" },
  }).jpeg().toBuffer();
  const maxBytes = 5 * 1024 * 1024;
  assert.equal(await storeSanitizedReportPhoto(photo, maxBytes, async () => false), "unavailable");
  assert.equal(await storeSanitizedReportPhoto(photo, maxBytes, async () => {
    throw new Error("Synthetic transport failure");
  }), "unavailable");
});
