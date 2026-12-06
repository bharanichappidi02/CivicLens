/** @param {Request} request @param {number} maximumBytes */
export async function readBoundedBytes(request, maximumBytes) {
  if (!request.body || Number(request.headers.get("content-length")) > maximumBytes) return null;

  const reader = request.body.getReader();
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) return null;
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBytes) {
        cancel();
        return null;
      }
      chunks.push(value);
    }
    return size && !signal.aborted ? Buffer.concat(chunks, size) : null;
  } catch {
    return null;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

/** @param {Request} request @param {number} [maximumBytes] */
export async function readBoundedJson(request, maximumBytes = 2048) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const bytes = await readBoundedBytes(request, maximumBytes);
  try {
    return bytes ? JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) : null;
  } catch {
    return null;
  }
}
