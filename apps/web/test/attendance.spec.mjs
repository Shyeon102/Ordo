import { test, expect } from "@playwright/test";
import { serveLocal } from "../scripts/local.mjs";
import { demoHashes } from "../../../packages/database/scripts/demo.mjs";
test("employee punches and requests a correction, manager verifies original events before approval", async ({
  browser,
}) => {
  const owner = crypto.randomUUID(),
    worker = crypto.randomUUID();
  const server = await serveLocal(null, 5198, await demoHashes(owner, worker));
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  async function login(username, password) {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
    await page.goto(server.origin + "/login");
    await page.locator("[name=username]").fill(username);
    await page.locator("[name=password]").fill(password);
    await button(page, "로그인").click();
    await page.getByRole("combobox", { name: "매장 선택" }).selectOption("east");
    return page;
  }
  try {
    const staff = await login("worker_a", worker);
    await expect(staff.getByText("매장 네트워크 확인 완료")).toBeVisible();
    await button(staff, "IN · 출근").click();
    await expect(button(staff, "OUT · 퇴근")).toBeEnabled();
    await button(staff, "IN · 출근").click();
    await expect(button(staff, "퇴근 누락 확인 후 새로 출근")).toBeVisible();
    await button(staff, "돌아가기").click();
    await button(staff, "OUT · 퇴근").click();
    await expect(staff.getByText("근무 완료", { exact: true })).toBeVisible();
    await button(staff, "근태 정정 요청").last().click();
    await staff.getByLabel("처리 사유").fill("기록 확인");
    await button(staff, "정정 요청 보내기").click();
    await expect(staff.getByText(/검토 대기/)).toBeVisible();
    const admin = await login("owner", owner);
    await button(admin, "요청 확인").click();
    await expect(admin.getByText(/원본 IN/)).toBeVisible();
    await expect(admin.getByText(/원본 OUT/)).toBeVisible();
    expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await admin.getByLabel("처리 사유").fill("확인 완료");
    await button(admin, "정정 승인").click();
    await expect(admin.getByText(/승인됨/)).toBeVisible();
    await staff.reload();
    await staff.getByRole("combobox", { name: "매장 선택" }).selectOption("east");
    await expect(staff.getByText("확인 완료", { exact: true })).toBeVisible();
    await admin.close();
    await staff.close();
  } finally {
    await server.close();
  }
});
