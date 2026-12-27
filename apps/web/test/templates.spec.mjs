import { test, expect } from "@playwright/test";
import { serveLocal } from "../scripts/local.mjs";

test("copies shift hours, saves a weekly pattern and applies it to future drafts", async ({ page }) => {
  const password = crypto.randomUUID();
  const server = await serveLocal(password, 5193);
  const action = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => action(name).click();
  try {
    await page.setViewportSize({ width: 1240, height: 785 });
    await page.goto(server.origin + "/login");
    await page.locator("[name=username]").fill("owner");
    await page.locator("[name=password]").fill(password);
    await click("로그인");
    await page.getByRole("link", { name: "주간 스케줄" }).click();
    await page.getByRole("combobox", { name: "매장 선택" }).selectOption("north");
    await click("다음 주");
    await page
      .getByRole("button", { name: /월.*일.*월/ })
      .first()
      .click();
    await click("근무 시간 템플릿");
    await click("템플릿 추가");
    await page.getByLabel("템플릿 이름").fill("오전");
    await page.getByLabel("시작 시간").fill("09:00");
    await page.getByLabel("종료 시간").fill("12:00");
    await click("저장");
    await expect(page.getByText("저장했어요.")).toBeVisible();
    await click("← 주간 스케줄");
    await click("근무 추가");
    await page.getByLabel("직원 선택").selectOption("worker-a");
    await click("오전 09:00–12:00");
    await expect(page.getByLabel("시작 시간")).toHaveValue("09:00");
    await expect(page.getByLabel("종료 시간")).toHaveValue("12:00");
    await page.getByLabel("종료 시간").fill("13:00");
    await click("임시저장");
    await expect(page.getByRole("button", { name: /worker-a.*09:00–13:00/ })).toBeVisible();
    await click("고정 스케줄");
    await click("이 주를 템플릿으로 저장");
    await page.getByLabel("템플릿 이름").fill("월요일 오전");
    await click("+ 배정 추가");
    await action("삭제").last().click();
    await expect(page.getByLabel("종료 시간")).toHaveValue("13:00");
    await click("저장");
    await click("적용 검토");
    await click("이 주에 임시저장");
    await expect(page.getByRole("alert")).toContainText("겹쳐요");
    await click("다음 주");
    await page.setViewportSize({ width: 320, height: 680 });
    await expect(action("이 주에 임시저장")).toBeVisible();
    expect(await page.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await click("이 주에 임시저장");
    await expect(page.getByText(/선택한 주에 초안/)).toBeVisible();
    await expect(page.getByRole("button", { name: /worker-a.*09:00–13:00/ })).toBeVisible();
  } finally {
    await server.close();
  }
});
