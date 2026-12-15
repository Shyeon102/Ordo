import { createMiddleware } from "hono/factory";
import { ApiError, type ApiEnv } from "./errors.js";

const maxBytes = 1024 * 1024;

export const guardRequest = createMiddleware<ApiEnv>(async (c, next) => {
  const request = c.req.raw;
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();

  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    throw new ApiError("ORIGIN_REJECTED");
  }
  if (Number(request.headers.get("Content-Length")) > maxBytes) {
    throw new ApiError("PAYLOAD_TOO_LARGE");
  }
  if (!request.body) return next();

  // Check actual bytes even when the declared length is small. Keep the raw
  // request readable for both the JSON validator and future auth adapters.
  const reader = request.body.getReader();
  let buffer = new Uint8Array(0);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const end = size + value.byteLength;
      if (end > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new ApiError("PAYLOAD_TOO_LARGE");
      }
      if (end > buffer.length) {
        const grown = new Uint8Array(Math.min(maxBytes, Math.max(end, buffer.length * 2)));
        grown.set(buffer);
        buffer = grown;
      }
      buffer.set(value, size);
      size = end;
    }
  } finally {
    reader.releaseLock();
  }
  c.req.raw = new Request(request, { body: buffer.subarray(0, size) });
  await next();
});
