import { test, expect } from "@playwright/test";
import { serveLocal } from "../scripts/local.mjs";
import { demoHashes } from "../../../packages/database/scripts/demo.mjs";

test("local demo credentials survive a clean restart and preserve role boundaries", async ({ browser }) => {
  const owner = crypto.randomUUID(),
    staff = crypto.randomUUID();
  const hashes = await demoHashes(owner, staff);
  for (const attempt of [1, 2]) {
    const server = await serveLocal(null, 5196, hashes);
    try {
      for (const [username, password, role] of [
        ["owner", owner, "admin"],
        ["worker_a", staff, "employee"],
      ]) {
        const page = await browser.newPage();
        try {
          await page.goto(server.origin + "/login");
          await page.locator("[name=username]").fill(username);
          await page.locator("[name=password]").fill(password);
          await page.getByRole("button", { name: "로그인", exact: true }).click();
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(
            role === "admin" ? "매장 현황" : "오늘 근무",
          );
          const me = await page.request.get(server.origin + "/api/v1/me");
          const { data } = await me.json();
          expect(data.isSuperAdmin).toBe(role === "admin");
          const from = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(
            new Date(data.serverTime),
          );
          const to = new Date(Date.parse(from) + 14 * 86400000).toISOString().slice(0, 10);
          const query = "?dateFrom=" + from + "&dateTo=" + to;
          const schedule = await page.request.get(server.origin + "/api/v1/stores/east/schedule" + query);
          if (role === "admin") {
            expect((await schedule.json()).data).toHaveLength(6);
          } else {
            expect(data.employeeId).toBe("worker-a");
            expect(schedule.status()).toBe(403);
            const personal = await page.request.get(server.origin + "/api/v1/me/schedule" + query);
            expect((await personal.json()).data).toEqual([]);
          }
        } finally {
          await page.close();
        }
      }
    } finally {
      await server.close();
    }
  }
});
