import { test, expect } from "@playwright/test";
import { serveLocal } from "../scripts/local.mjs";

test("real D1 onboarding, availability, private drafts, employee schedule and cancellation", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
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
    await page.getByRole("link", { name: "스케줄" }).click();
    await button("근무 가능 일정").click();
    await button("시간대 편집").click();
    await button("저장").click();
    await expect(page.getByRole("alert")).toBeVisible();
    for (const choice of await button("종일 가능").all()) await choice.click();
    await button("시간 지정").nth(1).click();
    await page.getByLabel("시작 시간").fill("18:00");
    await page.getByLabel("종료 시간").fill("24:00");
    await button("+ 시간대 추가").click();
    await page.getByLabel("시작 시간").last().fill("17:00");
    await page.getByLabel("종료 시간").last().fill("19:00");
    await button("저장").click();
    await expect(page.getByRole("alert")).toContainText("겹치지");
    await page.getByLabel("종료 시간").last().fill("18:00");
    await button("저장").click();
    await expect(page.getByText("저장했어요.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("17:00–18:00 / 18:00–24:00")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("week.png") });
    await button("날짜 예외").click();
    await button("기간").click();
    const from = await page.getByLabel("시작일").inputValue();
    const end = new Date(Date.parse(from) + 2 * 86400000).toISOString().slice(0, 10);
    await page.getByLabel("종료일").fill(end);
    await button("근무 불가").click();
    await page.setViewportSize({ width: 320, height: 680 });
    expect(await page.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.setViewportSize({ width: 390, height: 1030 });
    await page.mouse.move(0, 0);
    await page.screenshot({ path: test.info().outputPath("range.png"), fullPage: true });
    await button("예외 저장").click();
    await expect(page.locator("main li").filter({ hasText: "근무 불가" })).toHaveCount(3);
    await button("선택한 기간 예외 삭제").click();
    await button("삭제").click();
    await expect(button("선택한 기간 예외 삭제")).toHaveCount(0);
    await expect(page.locator("main li")).toHaveCount(3);
    await expect(page.locator("main li").filter({ hasText: "근무 불가" })).toHaveCount(0);
    await page.getByRole("button", { name: /스케줄로 돌아가기/ }).click();
    await button("다음 주").click();
    const manager = await context
      .browser()
      .newPage({ viewport: { width: 1240, height: 785 }, locale: "ko-KR" });
    manager.setDefaultTimeout(5000);
    const action = (name) => manager.getByRole("button", { name, exact: true });
    await manager.goto(server.origin + "/login");
    await manager.locator("[name=username]").fill("owner");
    await manager.locator("[name=password]").fill(password);
    await action("로그인").click();
    await manager.getByRole("link", { name: "주간 스케줄" }).click();
    await manager.getByRole("combobox", { name: "매장 선택" }).selectOption("north");
    await action("게시 이력").click();
    await expect(manager.getByText("아직 게시한 스케줄이 없어요.")).toBeVisible();
    await manager.getByRole("button", { name: /스케줄로 돌아가기/ }).click();
    await action("다음 주").click();
    await manager
      .getByRole("button", { name: /월.*일.*월/ })
      .first()
      .click();
    await action("근무 추가").click();
    await manager.getByLabel("직원 선택").selectOption({ label: "직원 02" });
    await manager.getByLabel("시작 시간").fill("11:00");
    await manager.getByLabel("종료 시간").fill("15:00");
    await manager.getByLabel("관리자 메모").fill("테스트 비공개");
    await action("임시저장").click();
    const block = manager.getByRole("button", { name: /직원 02.*11:00/ });
    await expect(block).toBeVisible();
    await manager.screenshot({ path: test.info().outputPath("board.png") });
    await page.reload();
    await button("다음 주").click();
    await expect(page.getByText("게시된 근무 없음")).toHaveCount(7);
    await action("스케줄 게시").click();
    await action("게시 전 검사").click();
    await expect(action("게시 확정")).toBeVisible();
    await manager.mouse.move(0, 0);
    await manager.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await manager.screenshot({ path: test.info().outputPath("review.png") });
    const last = manager.getByLabel("종료일");
    const original = await last.inputValue();
    await last.fill(await manager.getByLabel("시작일").inputValue());
    await expect(action("게시 전 검사")).toBeVisible();
    await expect(action("게시 확정")).toHaveCount(0);
    await last.fill(original);
    await action("게시 전 검사").click();
    await action("게시 확정").click();
    await expect(manager.getByText("스케줄을 게시했어요.")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 810 });
    await page.reload();
    await button("다음 주").click();
    await expect(page.getByText("11:00–15:00")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("mine.png") });
    await page.getByText("11:00–15:00").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("근무 상세");
    await expect(page.getByText("테스트 비공개")).toHaveCount(0);
    await page.getByRole("button", { name: /스케줄로 돌아가기/ }).click();
    await button("매장 전체").click();
    await page.getByLabel("매장 선택").selectOption("north");
    await page
      .getByRole("button", { name: /월.*일.*월/ })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /직원 02.*11:00/ })).toBeVisible();
    await page.mouse.move(0, 0);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: test.info().outputPath("team.png") });
    await block.click();
    await manager.getByLabel("종료 시간").fill("16:00");
    await action("임시저장").click();
    await expect(manager.getByRole("button", { name: /직원 02.*16:00/ })).toBeVisible();
    await manager.getByRole("button", { name: /직원 02.*16:00/ }).click();
    await action("근무 취소").click();
    await action("근무 취소").click();
    await expect(manager.getByRole("button", { name: /취소 예정/ })).toBeVisible();
    await action("스케줄 게시").click();
    await action("게시 전 검사").click();
    await action("게시 확정").click();
    await expect(manager.getByText("스케줄을 게시했어요.")).toBeVisible();
    await action("게시 이력").click();
    const history = manager.getByRole("list", { name: "게시 이력" });
    await expect(history.getByText("변경된 근무 1건")).toHaveCount(2);
    const timestamps = await history.locator("time").evaluateAll((nodes) => nodes.map((node) => node.dateTime));
    expect(Date.parse(timestamps[0])).toBeGreaterThanOrEqual(Date.parse(timestamps[1]));
    const viewport = manager.viewportSize();
    await manager.setViewportSize({ width: 320, height: 750 });
    expect(await manager.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await manager.setViewportSize(viewport);
    await manager.getByRole("button", { name: /스케줄로 돌아가기/ }).click();
    await expect(page.getByRole("button", { name: "게시 이력" })).toHaveCount(0);
    expect((await page.request.get(server.origin + "/api/v1/stores/north/schedule/publications")).status()).toBe(403);
    await page.reload();
    await button("다음 주").click();
    await expect(page.getByText("게시된 근무 없음")).toHaveCount(7);
    await page.getByRole("link", { name: "내 정보" }).click();
    await button("로그아웃").click();
    await page.waitForURL(server.origin + "/login");
    await page.goto(server.origin + "/account");
    await expect(page.getByRole("heading")).toHaveText("세션이 만료됐어요");
    await manager.getByRole("link", { name: "직원", exact: true }).click();
    await manager
      .locator("li")
      .filter({ hasText: "직원 02" })
      .getByRole("button", { name: "근무 가능 일정" })
      .click();
    await action("날짜 예외").click();
    await action("근무 불가").click();
    await action("예외 저장").click();
    await expect(manager.getByRole("alert")).toBeVisible();
    await manager.getByLabel("수정 사유").fill("테스트 협의");
    await manager.screenshot({ path: test.info().outputPath("manager.png") });
    await action("예외 저장").click();
    await expect(manager.getByText("저장했어요.")).toBeVisible();
    await manager.close();
  } finally {
    await server.close();
  }
});
