# WEB-00 · 인증 화면

루트에서 `pnpm install --frozen-lockfile` 후 `pnpm dev`를 실행한다. 로컬 Vite 서버 주소로 접속한다. `/api/` 요청은 개발과 preview에서 같은 출처의 Hono 앱으로 전달한다. 현재 실제 동작하는 경로는 `GET /api/v1/health`다. 인증 경로의 404는 연결 전 안내로 표시한다. 실제 자격 증명을 사용하지 않는다.

## 화면 확인

- [Figma 로그인](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=32-4472)과 [초대](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=32-4511)를 기준으로 한다. 390px에서 좌우 여백 각 21px, 버튼 높이 40px을 쓴다. 넓은 화면은 폼을 중앙에 최대 420px로 배치한다.
- `/`, `/login`, `/forgot-password`, `/session-expired`, `/forbidden`, `/invite/expired`, `/invite/used`에서 각 안내를 확인한다. `/account`는 세션 조회 결과를 기다린다.
- `/invite`와 `/reset-password`는 URL의 `#token=…`을 읽고 주소에서 지운다. 새로고침하면 원래 링크가 다시 필요하다. 토큰 형식만으로 대상자나 유효 여부를 판단하지 않는다. 서버가 TOKEN_INVALID만 제공하면 일반 오류를 표시한다.
- `src/theme.css`의 `:root`에서 주조색 `--primary`, 보조색 `--secondary`와 각각의 `-foreground` 글자색을 함께 조정한다. 컴포넌트는 의미별 Tailwind 클래스를 사용한다. 언어는 packages/i18n에서 관리하며 브라우저에 선택 언어만 저장한다.

## 검증

루트의 `pnpm test`는 웹 단위 테스트를 포함한다. 브라우저 검증은 Playwright Chromium을 설치한 뒤 `pnpm test:web`을 실행하거나 기존 Chrome으로 `ORDO_CHROME_CHANNEL=chrome pnpm test:web`을 실행한다. 로컬 5189 포트를 사용한다. 테스트용 응답은 Playwright에서만 주입한다. 화면 캡처는 apps/web/test-results 아래에서 확인한다.

## UI-00 · 업무 화면 공통 구조

`/account`는 `GET /api/v1/me`가 확인한 계정에 따라 직원 또는 관리자 화면으로 이동한다. 두 자격이 모두 있으면 모드를 선택한다. 직원은 내 정보에서, 관리자는 상단 또는 모바일 본문에서 모드를 바꾼다. 모드를 바꾸면 매장 선택을 초기화한다.

- `/account/employee`에서 홈, 스케줄, 근무기록, 내 정보를 전환한다.
- `/account/admin`에서 48rem 미만은 하단 탭과 추가 링크를, 그 이상은 사이드바를 사용한다. 관리자에게는 해당 권한과 관리 범위가 있는 항목을 표시한다. 서버에서 모든 요청의 권한과 매장 범위를 다시 검증해야 한다.
- 매장 선택은 페이지별로 받은 `GET /api/v1/stores` 목록을 현재 자격의 범위에 맞게 제한한다. 표시 날짜는 서버 시각을 Europe/Paris로 변환한다.
- 현재 API-01 연결 전이다. 브라우저 테스트에서만 합성 응답을 사용한다. `pnpm test:web`은 빌드 후 5189 포트에서 preview를 실행한다. test-results에서 modes, employee, admin-mobile, admin 캡처를 확인한다. 근태 버튼은 비활성 상태이며 일정·마감 등 세부 업무 화면은 후속 작업이다.
