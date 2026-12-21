import { test, expect } from "@playwright/test";
import { serveLocal } from "../scripts/local.mjs";

test("real D1 session, scoped registration, invitation and employee home", async ({ page, context }) => {
  const password = crypto.randomUUID();
  const server = await serveLocal(password, 5191);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const login = async (username, pass) => {
    await page.locator("[name=username]").fill(username);
    await page.locator("[name=password]").fill(pass);
    await button("로그인").click();
  };
  try {
    await page.setViewportSize({ width: 1240, height: 785 });
    await page.goto(server.origin);
    await login("owner", password);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("매장 현황");
    await page.getByRole("combobox", { name: "매장 선택" }).selectOption("north");
    await page.getByRole("link", { name: "직원", exact: true }).click();
    await button("직원 등록").click();
    await page.getByLabel("이름").fill("직원 02");
    await page.getByLabel("Demo east").check();
    await page.getByLabel("주간 계약시간").fill("20");
    await page.getByLabel("계약 시작일").fill("2026-12-01");
    await page.getByRole("heading", { level: 1 }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: test.info().outputPath("register.png") });
    await page.setViewportSize({ width: 320, height: 680 });
    expect(await page.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.screenshot({ path: test.info().outputPath("register-mobile.png") });
    const registered = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/employees"));
    await button("등록 후 초대 발급").click();
    expect((await registered).postDataJSON().contract.weeklyMinutes).toBe(1200);
    await expect(button("초대 링크 복사")).toBeVisible();
    await page.setViewportSize({ width: 1240, height: 785 });
    await page.mouse.move(0, 0);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: test.info().outputPath("issued.png") });
    // Keep the disposable link off the system clipboard.
    await context.grantPermissions([], { origin: server.origin });
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
    await button("초대 링크 복사").click();
    const url = await page.getByLabel("초대 링크", { exact: true }).last().inputValue();
    await button("로그아웃").click();
    await expect(page).toHaveURL(server.origin + "/login");
    await page.setViewportSize({ width: 390, height: 810 });
    await page.goto(url);
    const employeePassword = crypto.randomUUID();
    await page.locator("[name=username]").fill("staff_02");
    await page.locator("[name=password]").fill(employeePassword);
    await page.locator("[name=confirm]").fill(employeePassword);
    await button("계정 활성화").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("계정이 활성화됐어요");
    await page.getByRole("link").click();
    await login("staff_02", employeePassword);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("오늘 근무");
    await expect(page.getByRole("combobox", { name: "매장 선택" }).locator("option")).toHaveText([
      "내 소속 매장",
      "Demo east",
      "Demo north",
    ]);
    await page.reload();
    await page.getByRole("link", { name: "내 정보" }).click();
    await button("로그아웃").click();
    await page.waitForURL(server.origin + "/login");
    await page.goto(server.origin + "/account");
    await expect(page.getByRole("heading")).toHaveText("세션이 만료됐어요");
  } finally {
    await server.close();
  }
});
