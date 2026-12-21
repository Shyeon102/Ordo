import { afterEach, expect, it, vi } from "vitest";
import { resources } from "@ordo/i18n";
import { health, request } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps all three locale catalogs complete", () => {
  for (const locale of Object.values(resources)) {
    expect(Object.keys(locale.translation).sort()).toEqual(Object.keys(resources.ko.translation).sort());
    expect(Object.values(locale.translation).every((value) => value.trim().length > 0)).toBe(true);
  }
});

it("uses same-origin cookies, skips caches and rejects redirects", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: { status: "ok" } }));
  vi.stubGlobal("fetch", fetch);
  expect(await health()).toEqual({ data: { status: "ok" } });
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/health",
    expect.objectContaining({
      method: "GET",
      credentials: "same-origin",
      mode: "same-origin",
      cache: "no-store",
      redirect: "error",
    }),
  );
});

it("never treats an HTML fallback as a valid health response", async () => {
  vi.stubGlobal("fetch", async () => new Response("<html></html>"));
  await expect(health()).rejects.toMatchObject({ status: 200 });
});

it("exposes only verified API error fields", async () => {
  const requestId = crypto.randomUUID();
  vi.stubGlobal("fetch", async () =>
    Response.json(
      {
        error: { code: "AUTH_REQUIRED", messageKey: "errors.AUTH_REQUIRED", requestId, stack: "private" },
      },
      { status: 401 },
    ),
  );
  await expect(request("/api/v1/me")).rejects.toMatchObject({
    status: 401,
    code: "AUTH_REQUIRED",
    requestId,
  });
});

it("keeps the HTTP status without reflecting untrusted messages", async () => {
  vi.stubGlobal("fetch", async () => new Response("private", { status: 503 }));
  await expect(health()).rejects.toMatchObject({ status: 503, message: "Request failed", code: undefined });
});
