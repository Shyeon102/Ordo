# WEB-00 · 인증 화면

루트에서 `pnpm install --frozen-lockfile` 후 `pnpm dev`를 실행한다. 로컬 Vite 서버 주소로 접속한다. `/api/` 요청은 개발과 preview에서 같은 출처의 Hono 앱으로 전달한다. 기본 개발 서버에서 실제 동작하는 경로는 `GET /api/v1/health`다. 인증 경로의 404는 연결 전 안내로 표시한다. 실제 자격 증명을 사용하지 않는다.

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
- 기본 개발 서버에서 API-01은 비활성이다. 브라우저 테스트에서 합성 응답과 별도의 실제 로컬 세션을 검증한다. `pnpm test:web`은 빌드 후 5189 포트에서 preview를 실행한다. test-results에서 modes, employee, admin-mobile, admin 캡처를 확인한다. 근태 버튼은 비활성 상태이며 일정·마감 등 세부 업무 화면은 후속 작업이다.

## API-01 · 실제 인증을 사용하는 로컬 검증

1. 루트에서 대화형 터미널로 `pnpm dev:local`을 실행한다. 웹 빌드 후 127.0.0.1의 5190 포트에 새 임시 D1과 가상 데이터가 연결된다. 원격 Cloudflare 설정을 사용하지 않는다.
2. 터미널에 표시되는 로컬 URL에서 `owner`와 해당 실행의 임시 비밀번호로 로그인한다. 터미널 출력은 공유하지 않는다. 비대화형 환경에서는 프로세스에만 ORDO_LOCAL_PASSWORD를 전달한다. 실제 비밀번호를 재사용하거나 파일에 저장하지 않는다.
3. 매장 선택 → 직원 → 직원 등록에서 가상 이름과 소속을 입력한다. 주간 계약시간과 적용 시작일은 함께 입력하거나 함께 생략한다. 0분과 미입력은 구분한다.
4. 초대 발급 후 링크를 복사한다. 별도 브라우저 프로필에서 링크를 열고 새 아이디와 12~128자 임시 비밀번호를 설정한다. 테스트용 링크는 15분 동안 유효하다. 링크를 닫은 경우 직원 목록에서 다시 발급한다. 이전 링크는 만료된다.
5. 신규 직원으로 로그인해 소속과 홈을 확인한다. 관리자 로그아웃은 사이드바 또는 모바일 본문, 직원 로그아웃은 내 정보에 있다. Ctrl+C로 서버를 닫는다. 재시작하면 데이터와 자격 증명이 초기화된다.

[API-01 계약과 제한](../../docs/api/api-01.md)을 참고한다. 브라우저 검증은 기본 미리보기 5189와 격리된 D1 미리보기 5191을 사용한다. 시스템 클립보드는 변경하지 않고 수동 복사 경로를 테스트한다.

## 고정 계정으로 로컬 화면 확인

`pnpm dev:demo` 실행 후 [로그인](http://localhost:5190/login)에서 관리자 `owner` 또는 직원 `worker_a`로 접속한다. 두 역할을 동시에 확인하려면 일반 창과 시크릿 창을 나눠 쓴다. 기존 `dev:local`은 임시 비밀번호 방식을 유지한다.

새 환경에서는 서로 다른 12~128자 가상 비밀번호를 ORDO_DEMO_OWNER와 ORDO_DEMO_STAFF 환경 변수로 안전하게 입력하고 저장소 루트에서 한 번 실행한다. 실제 계정 비밀번호는 사용하지 않는다.

```sh
node --input-type=module -e 'import {provision} from "./packages/database/scripts/demo.mjs"; await provision(process.env.ORDO_DEMO_OWNER,process.env.ORDO_DEMO_STAFF)'
unset ORDO_DEMO_OWNER ORDO_DEMO_STAFF
```

Better Auth 해시만 `~/.config/ordo/local-demo.json`에 저장한다(0600, 기존 파일 덮어쓰기 금지). 서버 재시작 시 같은 계정으로 새 로컬 DB를 구성하며 수정한 일정은 초기화된다. east 매장 다음 주 월·화에 초안 6건이 있다. 직원에게는 공개한 본인 일정만 보인다.
