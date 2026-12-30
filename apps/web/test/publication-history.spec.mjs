import { test, expect } from "@playwright/test";
import { serveLocal } from "../scripts/local.mjs";

test("history restarts after a changed ETag and loads older publications without mixing versions", async ({ page }) => {
  const password = crypto.randomUUID();
  const server = await serveLocal(password, 5197);
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  try {
    let version = 1;
    let rejectCursor = true;
    await page.route("**/north/schedule/publications?*", async (route) => {
      const cursor = new URL(route.request().url()).searchParams.get("cursor");
      if (cursor) {
        expect(cursor).toBe("next+page");
        if (rejectCursor) {
          rejectCursor = false;
          return route.fulfill({ status: 400, json: {} });
        }
        version = 2;
      }
      await route.fulfill({
        headers: { etag: '"v' + version + '"' },
        json: {
          data: [{
            id: cursor ?? "first",
            storeId: "north",
            dateFrom: "2026-07-01",
            dateTo: "2026-07-03",
            publishedAt: cursor ? "2026-06-26T14:00:00Z" : "2026-06-27T14:00:00Z",
            changedShiftIds: cursor ? ["a"] : version === 1 ? ["a", "b"] : ["a", "b", "c"],
          }],
          meta: { nextCursor: cursor ? null : "next+page" },
        },
      });
    });
    await page.goto(server.origin + "/login");
    await page.locator("[name=username]").fill("owner");
    await page.locator("[name=password]").fill(password);
    await click("로그인");
    await page.getByRole("link", { name: "스케줄", exact: true }).click();
    await page.getByRole("combobox", { name: "매장 선택" }).selectOption("north");
    await click("게시 이력");
    await expect(page.getByText("변경된 근무 2건")).toBeVisible();
    await click("더 보기");
    await expect(page.getByRole("alert")).toBeVisible();
    await click("다시 시도");
    await expect(page.getByText("변경된 근무 2건")).toBeVisible();
    await click("더 보기");
    await expect(page.getByRole("alert")).toContainText("일정이 변경됐어요");
    await click("다시 시도");
    await expect(page.getByText("변경된 근무 3건")).toBeVisible();
    await click("더 보기");
    await expect(page.getByText("변경된 근무 1건")).toBeVisible();
    await expect(page.getByText("변경된 근무 2건")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "게시 이력" }).locator("time")).toHaveCount(2);
  } finally {
    await server.close();
  }
});
