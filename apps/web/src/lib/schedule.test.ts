import { it, expect, vi, afterEach } from "vitest";
import { adminRows, day, instant, period, hours } from "./schedule";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("uses the Paris date and Monday even when UTC and Paris cross a year boundary", () => {
  expect(day("2028-12-31T23:10:00Z")).toBe("2029-01-01");
  expect(period("2029-01-07")).toEqual({ dateFrom: "2029-01-01", dateTo: "2029-01-07" });
  expect(period("2028-02-13", true)).toEqual({ dateFrom: "2028-02-01", dateTo: "2028-02-29" });
});
it("refuses DST gaps and repeated minutes while preserving overnight shifts", () => {
  expect(instant("2026-03-29", "02:15")).toBeNull();
  expect(instant("2026-10-25", "02:15")).toBeNull();
  expect(instant("2026-03-29", "03:15")).toBe("2026-03-29T01:15:00.000Z");
  expect(hours({ startAt: "2026-12-01T22:15:00Z", endAt: "2026-12-01T23:30:00Z" })).toBe("23:15–00:30 +1");
});
it("refuses a mixed-version schedule instead of publishing with a partial preview", async () => {
  const fetch = vi.fn();
  for (const tag of ["one", "two"])
    fetch.mockResolvedValueOnce(
      Response.json(
        { data: [], meta: { nextCursor: tag === "one" ? "next" : null } },
        { headers: { etag: tag } },
      ),
    );
  vi.stubGlobal("fetch", fetch);
  await expect(adminRows("north", period("2029-01-07"), new AbortController().signal)).rejects.toMatchObject({
    status: 412,
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});
