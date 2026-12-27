import { expect, test, type Page } from "@playwright/test";
import type { Me } from "@ordo/contracts/dto";

const user: Me = {
  userId: "test",
  displayName: "직원 01",
  preferredLanguage: "ko",
  employeeId: "e",
  adminId: "a",
  isSuperAdmin: false,
  permissions: ["attendance.read", "store.read", "schedule.read", "employee.read", "closing.read"],
  adminStoreScope: { allStores: false, storeIds: ["2", "3"] },
  employeeStoreIds: ["1"],
  pushEnabled: false,
  serverTime: "2026-12-07T23:30:00Z",
};

async function session(page: Page, changes: Partial<Me> = {}) {
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: { data: { ...user, ...changes } } }));
  await page.route("**/api/v1/stores*", (route) => {
    const first = !new URL(route.request().url()).searchParams.has("cursor");
    const data = (first ? ["1", "2"] : ["3", "4"]).map((id) => ({
      id,
      name: "매장 " + id,
      legalEntityName: null,
      address: null,
      status: "ACTIVE",
    }));
    return route.fulfill({ json: { data, meta: { nextCursor: first ? "next + #" : null } } });
  });
}
async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: test.info().outputPath(name + ".png") });
}

test("employee navigation and role switch keep store scopes separate", async ({ page }) => {
  await session(page);
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("모드 전환");
  await shot(page, "modes");
  await page.getByText("직원 모드").press("Enter");
  const picker = page.getByRole("combobox", { name: "매장 선택" });
  await expect(picker.locator("option")).toHaveText(["매장 1"]);
  await expect(page.getByText("12월 8일 화요일 · 직원 01")).toBeVisible();
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link")).toHaveText(["홈", "스케줄", "근무기록", "내 정보"]);
  await expect(nav).toHaveCSS("height", "62px");
  await shot(page, "employee");
  await nav.getByText("스케줄").press("Enter");
  await expect(nav.locator("[aria-current]")).toHaveText("스케줄");
  await page.goBack();
  await expect(nav.locator("[aria-current]")).toHaveText("홈");
  await nav.getByText("내 정보").click();
  await page.getByText("모드 전환").click();
  await page.getByText("관리자 모드").click();
  await expect(picker.locator("option")).toHaveText(["전체 매장", "매장 2", "매장 3"]);
  await expect(nav.getByRole("link")).toHaveText(["현황", "스케줄", "직원", "알림"]);
  await picker.selectOption("3");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await shot(page, "admin-mobile");
  await nav.getByText("직원").click();
  await expect(picker).toHaveValue("3");
});

test("desktop menu follows R1 and adapts to a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 785 });
  await session(page);
  await page.goto("/account/admin");
  const side = page.getByRole("complementary");
  await expect(side).toHaveCSS("width", "184px");
  await expect(side.getByRole("link")).toHaveText([
    "매장 현황",
    "주간 스케줄",
    "직원",
    "근태 마감",
    "알림",
    "매장 설정",
  ]);
  await page.getByRole("combobox", { name: "매장 선택" }).selectOption("2");
  await shot(page, "admin");
  await side.getByText("근태 마감").press("Enter");
  await page.setViewportSize({ width: 390, height: 810 });
  await expect(side).toBeHidden();
  await expect(page.getByRole("link", { name: "근태 마감" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("combobox", { name: "매장 선택" })).toHaveValue("2");
});

test("denies missing role and permission on direct URLs", async ({ page }) => {
  await session(page, { employeeId: null, permissions: ["store.read"] });
  await page.goto("/account");
  await expect(page.getByRole("navigation").getByRole("link")).toHaveText(["현황", "알림"]);
  await expect(page.getByText("모드 전환")).toHaveCount(0);
  for (const path of ["admin/employees", "admin/schedule", "employee", "invalid"]) {
    await page.goto("/account/" + path);
    await expect(page).toHaveURL(/\/forbidden$/);
  }
});

test("no admin scope does not inherit employee stores", async ({ page }) => {
  await session(page, { adminStoreScope: { allStores: false, storeIds: [] } });
  await page.goto("/account/admin");
  await expect(page.getByRole("navigation").getByRole("link")).toHaveText(["알림"]);
  await expect(page.getByRole("combobox", { name: "매장 선택" })).toHaveCount(0);
});

test("French tabs and actions fit 320px and tablet", async ({ page }) => {
  await session(page);
  await page.goto("/");
  await page.getByRole("combobox").selectOption("fr");
  await page.route("**/api/v1/**/schedule?*", (route) =>
    route.fulfill({ headers: { etag: '"range"' }, json: { data: [], meta: { nextCursor: null } } }),
  );
  for (const width of [320, 768, 1240]) {
    await page.setViewportSize({ width, height: 520 });
    for (const path of ["employee/profile", "admin", "employee/schedule", "admin/schedule"]) {
      await page.goto("/account/" + path);
      await expect(page.getByRole("navigation")).toBeVisible();
      await expect(page.locator("select:visible").first()).toBeAttached();
      if (path.endsWith("schedule")) await expect(page.getByText("Semaine préc.")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await page.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
  }
});

test("employee retries a failed store list without enabling the clock", async ({ page }) => {
  await session(page, { adminId: null });
  await page.route("**/api/v1/stores", (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto("/account");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByRole("combobox", { name: "매장 선택" })).toHaveValue("1");
  await expect(page.getByRole("button", { name: "IN · 출근" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "OUT · 퇴근" })).toBeDisabled();
});

test("store query session expiry closes the workspace", async ({ page }) => {
  await session(page);
  await page.route("**/api/v1/stores", (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto("/account/admin");
  await expect(page).toHaveURL(/\/session-expired$/);
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("employee registration retries keep the key and invitation failures retry only issuance", async ({
  page,
}) => {
  await session(page, { permissions: ["employee.create", "employee.read", "employee.invite", "store.read"] });
  const keys: string[] = [];
  let issued = 0;
  await page.route("**/api/v1/employees*", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { data: [], meta: { nextCursor: null } } });
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length === 1) return route.abort();
    return route.fulfill({
      status: 201,
      json: {
        data: {
          id: "new",
          userId: "new-user",
          username: null,
          displayName: "가상 직원",
          employmentStatus: "ACTIVE",
          accountStatus: "INVITED",
          color: "#242424",
          storeIds: ["2"],
          hiredAt: null,
          terminatedAt: null,
        },
      },
    });
  });
  await page.route("**/api/v1/users/new-user/invitations", (route) => {
    issued++;
    if (issued === 1) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({
      status: 201,
      json: {
        data: {
          url: new URL("/invite#token=" + crypto.randomUUID(), page.url()).href,
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      },
    });
  });
  await page.goto("/account/admin/employees");
  await page.getByRole("button", { name: "직원 등록" }).click();
  await page.getByLabel("이름").fill("가상 직원");
  await page.getByRole("checkbox", { name: "매장 2" }).check();
  const submit = page.getByRole("button", { name: "등록 후 초대 발급" });
  await submit.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await submit.click();
  await expect(page.getByRole("heading", { name: "초대 관리" })).toBeVisible();
  await page.getByRole("button", { name: "초대 링크 발급" }).click();
  await expect(page.getByRole("button", { name: "초대 링크 복사" })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
  expect(issued).toBe(2);
});

test("availability requires explicit review on stale writes and uses Paris dates", async ({ page }) => {
  await session(page, { adminId: null, permissions: [] });
  let writes = 0;
  await page.route("**/availability**", async (route) => {
    const req = route.request();
    if (req.method() === "PUT") {
      writes++;
      expect(req.headers()["if-match"]).toBe('"previous"');
      return route.fulfill({ status: 412, json: {} });
    }
    const data = req.url().includes("recurring")
      ? []
      : [
          {
            localDate: "2026-12-08",
            source: writes ? "OVERRIDE" : "UNSET",
            availability: writes ? { type: "AVAILABLE", windows: [] } : null,
          },
        ];
    return route.fulfill({
      headers: { etag: writes ? '"current"' : '"previous"' },
      json: { data, meta: { nextCursor: null } },
    });
  });
  await page.goto("/account/employee/schedule?view=availability");
  await expect(page.getByLabel("적용 시작일")).toHaveValue("2026-12-08");
  await page.getByText("날짜 예외", { exact: true }).click();
  await page.getByRole("button", { name: "근무 불가" }).click();
  await page.getByRole("button", { name: "예외 저장" }).click();
  await page.getByRole("button", { name: "최신 일정 불러오기" }).click();
  await expect(page.locator("main li")).toContainText("종일 가능");
  expect(writes).toBe(1);
});

test("schedule requires fresh verification after 412 and retries an uncertain publication with the original key", async ({
  page,
}) => {
  await session(page, { permissions: ["schedule.read", "schedule.publish", "store.read"] });
  const data = Array.from({ length: 6 }, (_, i) => {
    const d = i < 3 ? "2026-12-08" : "2026-12-09";
    const employee = i % 3;
    const start = ["09:30", "10:00", "17:00"][employee];
    const end = ["14:00", "13:30", "21:30"][employee];
    return {
      id: "s" + i,
      storeId: "2",
      localDate: d,
      published: null,
      draft: {
        id: "r" + i,
        employeeId: "e" + employee,
        employeeName: "직원 0" + (employee + 1),
        color: ["#b58934", "#439a83", "#8977ad"][employee],
        startAt: d + "T" + start + ":00Z",
        endAt: d + "T" + end + ":00Z",
        kind: "ASSIGNED",
        shiftTemplateId: null,
        note: null,
      },
    };
  });
  let checks = 0;
  const keys: string[] = [];
  await page.route("**/stores/2/schedule?*", (r) =>
    r.fulfill({ headers: { etag: '"range"' }, json: { data, meta: { nextCursor: null } } }),
  );
  await page.route("**/schedule/publication-checks", (r) => {
    checks++;
    expect(r.request().headers()["if-match"]).toBe('"range"');
    return r.fulfill({ json: { data: { validationToken: "proof" + checks } } });
  });
  await page.route("**/schedule/publications", (r) => {
    keys.push(r.request().headers()["idempotency-key"]!);
    expect(r.request().postDataJSON().validationToken).toBe("proof" + checks);
    if (keys.length === 1) return r.fulfill({ status: 412, json: {} });
    if (keys.length === 2) return r.abort();
    return r.fulfill({
      status: 201,
      json: {
        data: {
          id: "p",
          storeId: "2",
          dateFrom: "2026-12-07",
          dateTo: "2026-12-13",
          publishedAt: "2026-12-08T11:00:00Z",
          changedShiftIds: data.map((s) => s.id),
        },
      },
    });
  });
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await page.setViewportSize({ width: 1240, height: 785 });
  await page.goto("/account/admin/schedule");
  await expect(page.getByText("미게시 변경 · 6")).toBeVisible();
  await expect(page.getByRole("button", { name: "근무 추가" })).toHaveCount(0);
  await shot(page, "grid");
  await page.setViewportSize({ width: 320, height: 680 });
  await click("월간 보기");
  await expect(page.getByRole("button", { name: "다음 달" })).toBeVisible();
  expect(await page.locator("main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await click("주간 스케줄");
  await click("스케줄 게시");
  await click("게시 전 검사");
  await click("게시 확정");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "게시 확정" })).toHaveCount(0);
  await click("최신 일정 불러오기");
  await click("게시 전 검사");
  await click("게시 확정");
  await expect(page.getByRole("alert")).toContainText("저장 결과");
  await click("게시 확정");
  await expect(page.getByText("스케줄을 게시했어요.")).toBeVisible();
  expect(keys[0]).not.toBe(keys[1]);
  expect(keys[1]).toBeTruthy();
  expect(keys[1]).toBe(keys[2]);
  expect(checks).toBe(2);
});
