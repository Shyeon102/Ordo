import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("mobile login uses R1 geometry, live health and the local API", async ({ page }) => {
  const health = page.waitForResponse((r) => r.url().endsWith("/api/v1/health"));
  await page.goto("/");
  const response = await health;
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["x-request-id"]).toBeTruthy();
  await expect(page.getByRole("heading")).toHaveText("로그인");
  await page.evaluate(() => document.fonts.ready);
  const primary = page.getByRole("button", { name: "로그인" });
  expect(await primary.boundingBox()).toMatchObject({ x: 21, width: 348, height: 40 });
  await page.screenshot({ path: test.info().outputPath("login.png") });
  await primary.click();
  await expect(page.getByLabel("아이디")).toBeFocused();
  await page.getByLabel("아이디").fill("demo");
  await page.getByLabel("비밀번호", { exact: true }).fill(randomUUID());
  await primary.click();
  await expect(page.getByRole("alert")).toContainText("인증 서비스가 아직 연결되지 않았어요");
  await expect(page).toHaveURL(/\/$/);
});

test("global primary and secondary colors reach both action styles", async ({ page }) => {
  await page.goto("/");
  await page.addStyleTag({ content: ":root { --primary: #333; --secondary: #ddd; }" });
  await expect(page.getByRole("button")).toHaveCSS("background-color", "rgb(51, 51, 51)");
  await expect(page.getByRole("link")).toHaveCSS("background-color", "rgb(221, 221, 221)");
});

test("keyboard and local language preference survive help navigation and reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox").selectOption("fr");
  await page.getByRole("link").press("Enter");
  await expect(page.getByRole("heading")).toHaveText("Mot de passe oublié");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.getByRole("link").click();
  await page.getByRole("combobox").selectOption("en");
  await expect(page.getByRole("heading")).toHaveText("Sign in");
});

test("one-time links are scrubbed and only a valid form is submitted", async ({ page }) => {
  const token = randomUUID();
  await page.goto("/invite#token=" + token);
  await expect(page).toHaveURL(/\/invite$/);
  await expect(page.getByRole("heading")).toHaveText("초대받은 계정 설정");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: test.info().outputPath("invite.png") });
  await page.locator("[name=username]").fill("demo");
  const password = randomUUID();
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button").click();
  await expect(page.getByRole("alert")).toContainText("일치하지");
  await page.locator("[name=confirm]").fill(password);
  await page.route("**/api/v1/invitations/redeem", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token, username: "demo", password });
    await route.fulfill({
      status: 409,
      json: {
        error: {
          code: "USERNAME_CONFLICT",
          messageKey: "errors.USERNAME_CONFLICT",
          requestId: randomUUID(),
        },
      },
    });
  });
  await page.getByRole("button").click();
  await expect(page.getByRole("alert")).toContainText("이미 사용 중인 아이디");
  await page.getByRole("button").click();
  await expect(page.locator("[name=username]")).toHaveValue("demo");
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state])),
  ).not.toContain(token);
});

test("password reset waits for acknowledgement and rejects missing links", async ({ page }) => {
  await page.goto("/reset-password");
  await expect(page.getByRole("heading")).toHaveText("링크가 만료됐어요");
  await page.goto("/reset-password#token=" + randomUUID());
  await expect(page.getByRole("heading")).toHaveText("비밀번호 재설정");
  await expect(page).toHaveURL(/\/reset-password$/);
  const password = randomUUID();
  await page.locator("[name=password]").fill(password);
  await page.locator("[name=confirm]").fill(password);
  await page.route("**/api/v1/password-resets/confirm", (route) =>
    route.fulfill({ json: { data: { ok: true } } }),
  );
  await page.getByRole("button").click();
  await expect(page.getByRole("heading")).toHaveText("비밀번호 변경 완료");
});

for (const width of [320, 390, 768, 1240]) {
  test("no horizontal overflow at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 390 ? 480 : 785 });
    await page.goto("/");
    await page.getByRole("combobox").selectOption("fr");
    for (const path of [
      "/login",
      "/forgot-password",
      "/session-expired",
      "/forbidden",
      "/invite#token=" + randomUUID(),
      "/reset-password#token=" + randomUUID(),
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width === 1240 && path === "/login") {
        expect(await page.locator("form").boundingBox()).toMatchObject({ x: 410, width: 420 });
        await page.screenshot({ path: test.info().outputPath("desktop.png") });
      }
    }
  });
}

for (const [status, message] of [
  [401, "세션이 만료됐어요"],
  [403, "접근 권한이 없어요"],
] as const) {
  test("account handles " + status, async ({ page }) => {
    await page.route("**/api/v1/me", (route) => route.fulfill({ status, json: {} }));
    await page.goto("/account");
    await expect(page.getByRole("heading")).toHaveText(message);
  });
}
