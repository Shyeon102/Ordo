# WEB-00 · 인증 화면

루트에서 `pnpm install --frozen-lockfile` 후 `pnpm dev`를 실행한다. 로컬 Vite 서버 주소로 접속한다. `/api/` 요청은 개발과 preview에서 같은 출처의 Hono 앱으로 전달한다. 현재 실제 동작하는 경로는 `GET /api/v1/health`다. 인증 경로의 404는 연결 전 안내로 표시한다. 실제 자격 증명을 사용하지 않는다.

## 화면 확인

- [Figma 로그인](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=32-4472)과 [초대](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=32-4511)를 기준으로 한다. 390px에서 좌우 여백 각 21px, 버튼 높이 40px을 쓴다. 넓은 화면은 폼을 중앙에 최대 420px로 배치한다.
- `/`, `/login`, `/forgot-password`, `/session-expired`, `/forbidden`, `/invite/expired`, `/invite/used`에서 각 안내를 확인한다. `/account`는 세션 조회 결과를 기다린다.
- `/invite`와 `/reset-password`는 URL의 `#token=…`을 읽고 주소에서 지운다. 새로고침하면 원래 링크가 다시 필요하다. 토큰 형식만으로 대상자나 유효 여부를 판단하지 않는다. 서버가 TOKEN_INVALID만 제공하면 일반 오류를 표시한다.
- `src/theme.css`의 `:root`에서 주조색 `--primary`, 보조색 `--secondary`와 각각의 `-foreground` 글자색을 함께 조정한다. 컴포넌트는 의미별 Tailwind 클래스를 사용한다. 언어는 packages/i18n에서 관리하며 브라우저에 선택 언어만 저장한다.

## 검증

루트의 `pnpm test`는 웹 단위 테스트를 포함한다. 브라우저 검증은 Playwright Chromium을 설치한 뒤 `pnpm test:web`을 실행하거나 기존 Chrome으로 `ORDO_CHROME_CHANNEL=chrome pnpm test:web`을 실행한다. 로컬 5189 포트를 사용한다. 테스트용 응답은 Playwright에서만 주입한다. 화면 캡처는 apps/web/test-results 아래에서 확인한다.
