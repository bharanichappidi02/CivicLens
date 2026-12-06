import assert from "node:assert/strict";
import { test } from "node:test";
import { readBoundedBytes, readBoundedJson } from "../src/lib/security/request-body.mjs";

test("JSON bodies use byte limits and require valid JSON and content type", async () => {
  const json = (body, headers = { "Content-Type": "application/json" }) =>
    new Request("https://example.invalid", { method: "POST", headers, body });
  assert.deepEqual(await readBoundedJson(json('{"label":"é"}')), { label: "é" });
  assert.equal(await readBoundedJson(json('{"label":"é"}'), 13), null);
  assert.equal(await readBoundedJson(json("{")), null);
  assert.equal(await readBoundedJson(json("{}", { "Content-Type": "text/plain" })), null);
  assert.equal(await readBoundedJson(json("{}", { "Content-Type": "application/json", "Content-Length": "4096" })), null);
});

test("streaming bodies without a length header stop when bytes exceed the cap", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) { controller.enqueue(Uint8Array.of(1, 2)); },
    cancel() { cancelled = true; },
  });
  const request = new Request("https://example.invalid", { method: "POST", body, duplex: "half" });
  assert.equal(await readBoundedBytes(request, 3), null);
  assert.equal(cancelled, true);
});
