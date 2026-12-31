# 2026-12-31 · [API-03] 출퇴근과 근태 정정

## 목적과 요구사항
ATT-01~06, EXC-01~07, EMP-18~21, ADM-22~27 관련 기능을 기존 직원 홈과 관리자 매장 현황에 연결했다. 공개 스케줄, 실근무, 정정 이력을 분리한다. 기존 API v0.4의 근태·예외·정정 19개 경로를 구현했다. 공용 계약·DB 마이그레이션·의존성 변경은 없다.

## 변경 범위와 주요 결정
- apps/api/src/identity.ts, attendance.ts, attendance-store.ts에서 인증, 조직과 매장 권한, 세션 조회, ETag, 재시도 키, 마감 잠금, 조건부 갱신과 감사·알림 기록을 통합했다. 성공 결과와 근태 변경은 같은 로컬 D1 배치로 검증했다.
- apps/api/src/punch.ts에서 서버가 제공한 IPv4·IPv6 주소를 활성 CIDR과 대조한다. 여러 매장이 일치하거나 신뢰할 주소가 없으면 차단한다. 공개 배정과 연결하고 배정 밖의 IN은 관리자에게만 알린다. 중복 출근은 이전 세션을 명시적으로 확인해야 진행된다. OUT 없는 세션은 자정에 종료하지 않는다.
- apps/api/src/corrections.ts, attendance-detection.ts에서 직원 요청과 취소, 관리자 검토와 수정 승인·거절, 직접 정정 및 예외 처리를 지원한다. 본인 정정 및 승인을 차단하고 원본 이벤트를 보존한다. 누락 검사는 유예시간을 명시한 내부 호출만 가능하다.
- apps/web/src/lib/api.ts, ui/attendance.tsx, ui/workspace.tsx, apps/web/scripts/local.mjs와 packages/i18n/src/{ko,en,fr}.ts에서 출퇴근과 정정 흐름을 연결했다. 고정 계정 로컬 데모에서만 east의 가상 IP를 사용한다.
- packages/database/test/attendance.test.mjs와 apps/web/test/attendance.spec.mjs를 추가했다. docs/api/api-03.md에 정책 경계와 확인 방법을, PROGRESS.md에 진행 상황을 기록했다.

## 실제 검증
- pnpm install --frozen-lockfile, pnpm typecheck, pnpm build 성공.
- pnpm test 총 164건 통과. 계약 7건, 로컬 D1 66건, API 83건, 웹 8건이다. 기존 Cloudflare 테스트 풀 이름 변경 경고가 있다.
- 신규 D1 테스트 8건에서 네트워크 위조·중복 범위 거부, 동시 출근과 재시도, 공개 배정 연결, 다른 매장 퇴근 거부, 양쪽 누락과 알림, 월 경계와 마감, 승인·취소 경합, 본인 승인 차단, 원본 보존 및 감사 실패 시 롤백을 확인했다.
- ORDO_CHROME_CHANNEL=chrome pnpm test:web 26건 통과. 320px에서 직원 출퇴근, 누락 확인 취소, 요청, 관리자 원본 조회 및 승인, 직원 결과 조회를 검증했다. 데모의 비로그인 근무 상태 요청은 401이다.
- 초기 검증에서 기존 월 마감 행의 중복 삽입을 발견해 없는 달만 생성하도록 수정했다. 브라우저 테스트에서 중복 텍스트 선택과 매장 선택 전 불필요한 일정 요청을 수정하고 전체 재검증했다.

## 미검증과 다음 작업
- OD-05의 실제 매장별 네트워크, 신뢰 에지 연결, 실기기, 원격 부하 및 실제 푸시는 미검증이다. 운영 DB 접근이나 배포는 하지 않았다. OD-07 감지 유예시간과 자동 실행은 미확정이다.
- API-04에서는 최신 세션 revision에 연결된 계산 대기와 정책 버전 처리부터 이어간다. 식사 차감·반올림·월 경계 배분을 임의로 적용하지 않았다.

## 의존성과 병합 순서
#17 → #18 → #19 → #20 → #21 → 이 PR. 기준은 codex/api-02-publication-history d17c976이다. 선행 병합 후 main과 차이를 다시 확인하고 사용자가 병합한다. 커밋은 git log --stat d17c976..codex/api-03-attendance로 확인한다.

# 2026-12-27 · [API-02F] 매장별 스케줄 게시 이력

## 목적과 범위
SCH-02·05, ADM-21. 관리자가 선택한 매장에서 최초 게시 및 재게시 내역을 확인하도록 주간·월간 편집 화면에 게시 이력을 연결했다. 일정 편집 날짜와 보기 방식은 돌아왔을 때 유지한다.

## 변경 내용과 판단
- apps/web/src/ui/admin-schedule.tsx, publication-history.tsx에 읽기 전용 목록을 추가했다. 매장의 전체 이력을 최신순으로 조회한다. 연도를 포함한 근무 기간, 파리 현지 게시 시각, 변경 근무 수를 표시한다. 계약에서 제공하지 않는 게시자나 과거 근무 상세는 추정하지 않는다.
- apps/web/src/lib/schedule.ts에서 기존 GET /api/v1/stores/{storeId}/schedule/publications 응답을 검증한다. 사용자·매장별로 조회를 분리하고 20건씩 요청한다. 매장 불일치와 ETag 변경 시 페이지 병합을 차단한다. 재시도하면 첫 페이지부터 다시 조회한다.
- packages/i18n/src/{ko,en,fr}.ts에 문구를 추가했다. 기존 schedule.read 권한과 서버 검증을 유지한다. API·DB·의존성 변경은 없다.
- apps/web/test/onboarding.spec.mjs에서 로컬 D1 빈 목록, 게시와 취소 재게시 순서 및 건수, 직원 화면과 API 403, 320px 가로 넘침을 확인했다. apps/web/test/publication-history.spec.mjs에서 페이지 만료와 버전 변경 복구를 모의 응답으로 검증했다.

## 검증
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 성공. 계약 7건, DB 58건, API 83건, 웹 8건 총 156건 통과.
ORDO_CHROME_CHANNEL=chrome pnpm test:web 최종 25건 통과. 최초 타입 검사에서 매장 미선택 화면의 잘못된 버튼을 제거했고 신규 테스트의 모바일 메뉴 선택자를 수정한 뒤 재검증했다.

## 미검증과 다음 작업
실기기, 원격 D1 대량 이력 성능, 실제 알림은 미검증이다. 기존 API는 서버에서 전체 이력을 읽은 뒤 페이지를 나눈다. 장기 운영 전 부하 확인이 필요하다. 다음은 API-03 근태의 공개 일정 연동과 출퇴근 검증이다.

## 의존성과 병합 순서
#17 → #18 → #19 → #20 → 이 PR. #20의 codex/local-demo-accounts 82c4dc2 기준이다. 선행 병합 후 main과 차이를 다시 확인하고 사용자가 병합한다. 커밋은 git log --stat 82c4dc2..codex/api-02-publication-history로 확인한다.

# 2026-12-27 · [QA] 로컬 고정 테스트 계정

## 목적과 범위
IAM-07·10, SCH-02, SEC-02 관련 로컬 QA. 관리자와 직원이 재시작 후에도 같은 아이디와 비밀번호로 로그인해 초안 공개 전후의 화면을 비교할 수 있게 했다.

## 구현과 주요 결정
- package.json, apps/web/scripts/{demo,local}.mjs에서 pnpm dev:demo를 분리했다. localhost:5190으로 기존 127.0.0.1 테스트 세션과 쿠키를 분리하고 기존 임시 로그인 흐름을 유지한다.
- packages/database/scripts/{demo,local}.mjs에서 저장소 밖 사용자 전용 파일(0600)에 해시만 보관한다. 로컬 Miniflare에 가상 관리자와 직원, 시간 템플릿 4개, 주간 패턴 2개, 다음 주 초안 6건을 재생성한다. 재시작 시 일정 변경은 사라진다.
- apps/web/README.md에 설정 방법을 기록했다. apps/web/test/demo.spec.mjs는 매번 임의 비밀번호로 서버를 두 번 실행하고 양쪽 로그인, 직원의 관리자 조회 거부(403), 공개 전 개인 일정 비노출을 검증한다.

## 실제 검증
- pnpm install --frozen-lockfile, pnpm typecheck, pnpm build 성공
- pnpm test 156건 통과(계약 7, DB 58, API 83, 웹 8)
- ORDO_CHROME_CHANNEL=chrome pnpm test:web 24건 통과
- 실행 중인 localhost:5190에서 두 로그인 모두 HTTP 200 및 /me 권한 확인. 로컬 해시 파일 권한 0600 확인.

## 미검증과 다음 작업
실기기와 매장 환경은 미검증이다. 운영 DB 접근과 배포는 하지 않았다. 다음 단계로 관리자와 직원 창을 나눠 공개 전후 화면을 검토한다.

## 의존성과 병합 순서
#17 → #18 → #19 → 이 PR. 기준은 codex/api-02-templates (3f9c3c0). 선행 병합 후 main 대비 변경분을 다시 확인한다. 커밋 조회는 git log --stat 3f9c3c0..codex/local-demo-accounts 로 가능하다.

# 2026-12-27 · [API-02E] 근무 시간 템플릿과 고정 스케줄 일괄 적용

## 목적과 범위
SHT-01·02, SCH-04·06, ADM-14·15·18·19. 근무 시간 템플릿을 선택해 복사하고 주간 배정 패턴을 저장한 뒤 선택한 주에 임시저장하는 흐름을 구현했다. 하나의 기능 단위로 기존 API 계약과 웹을 함께 연결했다.

## 구현 및 검토 사항
- apps/api/src/templates.ts, identity.ts, schedule.ts, schedule-validation.ts에서 매장별 시간·주간 템플릿 목록과 상세, 생성, 교체, 적용 등 9개 경로를 구현했다. 조회는 schedule.read, 관리는 schedule.template.manage, 적용은 schedule.write 및 매장 범위를 검사한다.
- 시간 정보는 배정 시 복사하고 조정할 수 있다. 유형 비활성화는 기존 배정에 영향을 주지 않는다. 주간 배정은 월요일 기준이며 야간 종료, 파리 서머타임, 직원 소속, 가능 일정, 패턴 내부 및 타 매장 중복을 검사한다. 주간 ETag와 재시도 키를 사용하고 D1 배치 한 번으로 초안, 감사 로그, 성공 기록을 확정한다. 기존 근무를 덮어쓰거나 자동 게시하지 않는다.
- apps/web/src/lib/{templates,schedule}.ts와 apps/web/src/ui/{templates,admin-schedule,shift-editor}.tsx에 목록·편집·주간 복사·날짜별 미리보기와 적용을 추가했다. packages/i18n/src/{ko,en,fr}.ts와 PROGRESS.md를 갱신했다. Figma 플러그인 호출 한도로 ADM-18·19 원본은 Chrome에서 확인했다. 목업의 직무 및 정렬 순서 항목은 v0.4 계약에 따라 제외했다.

## 검증
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 통과. 계약 7개, 로컬 D1 58개, API 83개, 웹 8개로 총 156개다. ORDO_CHROME_CHANNEL=chrome pnpm test:web 23개 통과. 기존 Cloudflare 테스트 풀 이름 변경 경고가 있다.

- packages/database/test/identity-flow.test.mjs에서 권한·매장 격리, 비활성화, 재시도, 버전 충돌, 야간 및 DST, 내부 중복과 배치 실패 시 전체 롤백을 확인했다.
- apps/web/test/templates.spec.mjs에서 시간 복사 후 수정, 주간 저장과 배정 제거, 동일 주 중복 차단, 다음 주 초안 적용 및 320px 화면을 확인했다.

## 남은 검증 및 후속 작업
최대 500건의 원격 D1 처리량, 실제 직원 기기 및 매장 운영은 미검증이다. 실제 푸시와 배포는 실행하지 않았다. 다음은 게시 이력 목록과 실제 사용 피드백 반영이다. 임시 미리보기 실행 도구는 저장소 변경에 포함하지 않았다.

## 의존성과 병합 순서
#18의 codex/api-02-schedule-web b489d7b에서 분기했다. git log --stat b489d7b..codex/api-02-templates로 커밋을 확인한다. #17, #18 순으로 먼저 병합한 뒤 main 대상의 변경분을 다시 확인하고 사용자가 병합한다.

# 2026-12-27 · [API-02D] 관리자 스케줄 편집·게시와 직원 공개 일정 웹 연결

## 목적과 범위
SCH-01·02·03·05·06·07, EMP-08~10, ADM-14~17·20·21의 일정 작성, 검토, 게시와 직원 조회 흐름을 API-02C에 연결했다. 데이터는 세션의 매장 범위와 권한으로 제한된다. 서버 계약, 마이그레이션, 공용 의존성 변경은 없다.

## 변경 내용
- apps/web/src/ui/workspace.tsx, admin-schedule.tsx, schedule-controls.tsx에서 관리자 매장 선택, 주간 이동, 월간 날짜 선택, 직원별 시간표와 미게시 건수를 표시한다. 데스크톱은 인접 이틀, 좁은 화면은 선택한 하루를 표시한다. 짧거나 겹쳐 보이는 근무는 목록으로 표시한다.
- shift-editor.tsx, publication.tsx에서 직원과 시간 직접 입력, 익일 종료, 관리자 전용 메모, 임시저장, 수정·취소, 날짜 범위별 공개본과 변경안 비교를 제공한다. 범위 변경 시 검사 결과를 버린다. 412 이후 다시 읽고 검사해야 게시할 수 있다. 응답을 받지 못한 게시 요청은 같은 키로 재시도한다.
- employee-schedule.tsx에서 개인 주간표, 매장별 날짜 이동과 스와이프, 공개 근무 상세 및 기존 가능 일정 진입을 지원한다. 템플릿 분류가 없는 공개 응답은 시작 시각순으로 표시한다. 직원 색상은 데이터에 따라 적용하고 나머지는 기존 전역 색상 토큰을 사용한다.
- apps/web/src/lib/api.ts, schedule.ts에서 조건부 POST와 본문 없는 DELETE, 범위 ETag 일치 확인, 페이지 수집, Europe/Paris 변환을 처리한다. 중복·누락되는 현지 시각은 새로 입력할 수 없다. packages/i18n/src/ko.ts, en.ts, fr.ts와 PROGRESS.md를 갱신했다.

## 검증
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 통과. 계약 7, API 83, 로컬 D1 54, 웹 8로 총 152개다. ORDO_CHROME_CHANNEL=chrome pnpm test:web 22개 통과. Cloudflare 테스트 풀 이름 변경 경고가 있다.

- apps/web/src/lib/schedule.test.ts에서 연도 경계, 윤년, 서머타임 전환, 자정 및 다른 버전의 페이지 혼합 거부를 확인했다.
- apps/web/test/onboarding.spec.mjs에서 가상 관리자와 직원의 독립 세션으로 초안 비공개, 범위 변경 후 재검사, 게시·개인/매장 조회, 수정과 취소 재게시를 확인했다.
- apps/web/test/navigation.spec.ts에서 모의 412 이후 강제 재검사, 통신 장애 시 키 재사용, 읽기 전용 권한과 프랑스어 320·768·1240px 가로 넘침을 확인했다.

## 미검증과 다음 작업
Figma ADM-14·15와 EMP-08·09 원본을 확인했다. 게시 검토 원본은 Figma 호출 제한으로 직접 대조하지 못해 저장소 화면 명세와 API를 따랐다. 실기기 Safari, 실제 알림, 원격 D1, 실매장 검증은 제외했다. 다음은 시간·고정 스케줄 템플릿 API 및 일괄 적용, 과거 게시 목록 화면이다. 현재는 근무 구간별로 직접 저장한다.

## 의존성과 병합 순서
PR #17의 codex/api-02-schedule 0d3a57b에서 분기했다. git log --stat 0d3a57b..codex/api-02-schedule-web으로 커밋을 확인한다. #17 병합 후 이 PR의 대상을 main으로 맞추고 변경분을 다시 확인한 뒤 사용자가 병합한다.

# 2026-12-27 · [API-02C] 스케줄 초안과 공개 전 검증 및 재공개

## 목적과 범위
SCH-01, SCH-02, SCH-03, SCH-05, SCH-06, AVL-06, IAM-10, DAT-01. 관리자 초안과 직원 공개본을 분리하고 선택한 기간을 검사한 뒤 게시하는 API-02 서버 단계다. 기존 OpenAPI와 DB 스키마는 유지한다.

## 구현
- apps/api/src/identity.ts에 schedule.ts를 연결했다. 매장 관리자 일정, 개인 및 매장 공개 일정, 근무 상세와 생성·수정·취소, 공개 전 검사·게시·이력 등 10개 경로를 제공한다. 직원 응답에는 초안과 관리자 메모가 없다.
- apps/api/src/schedule-validation.ts와 availability.ts에서 파리 현지 날짜별 가능 시간, 기간 예외, 자정 경계, 직원 상태와 소속, 다른 매장 및 선택 범위 외 근무와의 중복을 검사한다. 공개 전 검사와 게시에서 동일한 검증을 실행한다. 다른 매장의 세부 정보는 반환하지 않는다.
- 전체 범위 ETag에 묶인 서명 토큰을 검사한다. 조직 버전과 초안 포인터를 확인하고 공개 이력, 취소 이력, 감사 로그, 수신함, 수신 동의한 구독의 발송 대기열 및 재시도 결과를 한 배치에 저장한다. 실제 발송은 실행하지 않는다.
- packages/database/test/identity-flow.test.mjs에 로컬 D1 시나리오 6개를 추가하고 PROGRESS.md를 갱신했다. 커밋은 git log --stat 8bc2173..codex/api-02-schedule로 확인한다.

## 검증
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 통과. 계약 7개, API 83개, 로컬 D1 54개, 웹 5개로 총 149개가 통과했다. ORDO_CHROME_CHANNEL=chrome pnpm test:web 기존 회귀 21개 통과. Cloudflare 테스트 풀 이름 변경 경고가 있다.

실제 로컬 세션과 가상 데이터로 초안 비공개, 자정 초과, 1ms 중복과 경계 맞닿음, 잘못된 토큰, 부분 게시, 변경하지 않은 일정의 재검증, 취소 재공개, 권한 회수 후 재시도, 동시 게시, 감사 기록 실패 시 전체 롤백을 확인했다.

## 미검증과 다음 작업
OD-10은 미결이다. 미설정 상태는 AVAILABILITY_UNSET으로 차단한다. 조회·게시 범위는 최대 31일이며 단일 근무 처리에도 반복량 제한을 위해 31×24시간 상한을 뒀다. 기간 전체 조회 후 페이지를 나누므로 큰 이력과 다수 직원의 원격 D1 처리량은 추가 검증이 필요하다. 운영 데이터, 배포, 실제 푸시 발송은 제외했다. 다음은 관리자 주간 편집·공개 검토와 직원 공개 일정 웹 화면이다. 템플릿 일괄 적용은 별도 작업이다.

## 의존성과 병합 순서
#16까지 병합된 main 8bc2173에서 분기했다. 선행 미병합 PR은 없으며 사용자가 검토 후 직접 병합한다.

# 2026-12-22 · [API-02B] 직원 및 관리자 근무 가능 일정 웹 연결

## 목적과 범위
AVL-01~07과 EMP-11~14, ADM-12~13의 가능 일정 입력·조회 흐름을 연결했다. 직원은 스케줄 탭에서 편집한다. 관리자는 직원 목록에서 대상자를 선택한다. 조회와 수정 권한을 구분하며 최종 권한과 매장 범위는 서버가 확인한다.

## 변경 내용
- apps/web/src/ui/availability.tsx, workspace.tsx, employees.tsx에서 파리 기준 날짜, 미설정 요일, 복수 시간대와 24시 종료, 적용 시작일, 하루 및 기간 예외와 삭제 확인, 관리자 수정 사유를 처리한다. Figma 주간표와 기간 입력 화면을 참고했다. 날짜 선택은 브라우저 기본 입력을 사용하고 적용 결과를 일별로 표시한다. 월간 달력은 남아 있다.
- apps/web/src/lib/api.ts에서 조건부 PUT과 DELETE를 지원한다. 조회한 범위의 ETag를 사용하고 충돌 시 사용자 재조회 전 저장을 막는다. 공개 근무 충돌일을 안내하고 기존 배정을 유지한다.
- packages/i18n/src/ko.ts, en.ts, fr.ts에 문구를 추가했다. apps/web/test/navigation.spec.ts와 onboarding.spec.mjs 및 PROGRESS.md를 갱신했다. git log --stat 912e86f..codex/api-02-web에서 확인할 수 있다.

## 검증
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 143/143, ORDO_CHROME_CHANNEL=chrome pnpm test:web 21/21 통과. 가상 직원 초대 후 반복 등록, 시간 중복 거부, 새로고침, 3일 예외 및 삭제, 관리자 대리 변경을 로컬 D1에서 검증했다. 412 응답은 브라우저에서 모의 검증했다. 입력 오류 안내 보완 후 타입 검사, 웹 단위 5개와 브라우저 21개를 재실행해 통과했다.

## 미검증과 다음 작업
실기기 Safari, 원격 D1, 실매장 및 실제 알림은 검증하지 않았다. 기존 Cloudflare 테스트 풀 경고가 있다. OD-10은 미결이며 기간은 API와 동일하게 최대 31일이다. 다음은 스케줄 공개 전 서버 검증과 배정 검토 연결이다.

## 의존성과 병합 순서
선행 PR #14의 codex/api-02-availability에서 분기했다. #14 병합 후 main과 차이를 다시 확인하고 사용자가 직접 병합한다. 이번 변경은 codex/api-02-web에 있다.

# 2026-12-22 · [API-02A] 반복 가능 일정과 기간 예외 및 공개 근무 충돌 검사

## 목적과 범위
AVL-01~07, IAM-01/10, DAT-01. apps/api/src/availability.ts, identity.ts, packages/database/test/identity-flow.test.mjs, PROGRESS.md를 변경했다. git log --stat 399020b..codex/api-02-availability로 확인한다.

- 기존 API 계약의 반복 일정 조회·교체, 날짜별 적용 결과, 단일 날짜와 양 끝을 포함하는 기간 예외의 적용·삭제 7개 경로를 구현했다. 요일 중복, 겹치는 구간 및 잘못된 시간과 날짜를 거부한다. 기간은 초기 제안에 맞춰 최대 31일로 제한하며 분할 저장하지 않는다.
- 본인 외에는 조회 시 담당 매장 교집합, 쓰기 시 전체 소속과 권한, 협의 사유를 요구한다. API-00의 범위별 ETag와 DB-01 조직 버전 검사로 관련 일자와 감사 이력, 직원 수신함 기록을 하나의 D1 배치로 반영한다. 외부 푸시는 발송하지 않는다.
- Europe/Paris 자정·DST에 따라 실제 근무를 분리하고 권한이 있는 공개 충돌만 응답한다. 다음 반복 버전과 날짜 예외를 보존한다. 공개 일정은 변경하지 않으며 미설정 상태는 UNSET으로 반환한다.

## 검증 및 후속 작업
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 143/143(계약 7, API 83, 로컬 D1 48, 웹 5) 통과. 중간 일자 오류 전체 롤백, 동시 저장, 권한, 복원, DST와 공개 포인터 보존을 검증했다. 기존 테스트 풀 경고가 있다. 원격 D1, 장기간 누적 데이터의 성능, 현장 알림은 미검증이다. OD-10은 미결이다. 다음은 직원·관리자 웹 연결이다.

## 의존성과 병합 순서
선행 PR #13의 codex/api-01-web에서 분기했다. #13 병합 후 main과 차이를 다시 확인하고 사용자가 직접 병합한다. 이번 변경은 codex/api-02-availability에 있다.

# 2026-12-21 · [API-01C] 로컬 D1과 직원 등록·초대·로그인 웹 흐름 연결

## 목적과 범위
IAM-01/07/10, ORG-01, ELM-01/02/06, CTR-01, I18N-01/02, ADM-05/09, AUTH-01/02. git log --stat ac8717f..codex/api-01-web에서 커밋과 변경 파일을 확인한다.

- apps/api/src/{identity,workforce}.ts에서 GET /employees를 연결했다. employee.read 및 관리 매장 교집합을 검사한다. 다른 소속을 제외해 반환하며 재직 직원만 표시한다.
- apps/web/src/{app.tsx,lib/api.ts,theme.css,ui/employees.tsx,ui/workspace.tsx}와 packages/i18n/src/{ko,fr,en}.ts에 등록, 링크 발급·복사·재발급, 로그아웃을 구현했다. Figma 호출 제한으로 브라우저에서 [등록](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=32-6162)과 [초대](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=32-6362)를 확인했다. 계약은 시간·분을 분리하고 시작일을 추가했다. 등록 재시도는 같은 키를 사용하고 발급 실패는 등록을 반복하지 않는다.
- apps/web/scripts/local.mjs와 packages/database/scripts/local.mjs에서 로컬 전용 Miniflare와 DB-01 마이그레이션, 가상 계정을 사용한다. 루트와 DB 패키지 설정, 잠금 파일, README 두 곳, docs/api/api-01.md와 디자인 결정을 갱신했다. 대화형 터미널에서 pnpm dev:local로 실행한다. owner 계정의 실행별 임시 비밀번호와 URL이 터미널에 표시되므로 출력을 공유하지 않는다. 테스트용 만료는 15분이며 운영 정책은 미정이다.

## 검증
- pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 136/136(계약 7, API 83, 로컬 D1 41, 웹 5), ORDO_CHROME_CHANNEL=chrome pnpm test:web 20/20 통과. 인덱스에서 꺼낸 새 사본으로도 재현했다. 기존 테스트 풀 이름 변경과 터미널 색상 경고가 있다.
- packages/database/test/identity-flow.test.mjs와 apps/web/test/{navigation.spec.ts,onboarding.spec.mjs}에서 범위 밖 매장 제외, 응답 유실과 발급 재시도, 실제 Better Auth 쿠키를 통한 관리자 로그인 → 매장 선택 → 복수 소속 직원 등록 → 초대 → 로그아웃 → 직원 아이디 설정 → 직원 홈 및 세션 종료를 확인했다. 1240px과 320px 등록 화면을 확인했다. 시스템 클립보드는 변경하지 않고 수동 복사 경로를 확인했다.
- pnpm dev:local 비대화형 검증에서 루트와 health는 200, 미로그인 me는 401이었다. 테스트 서버는 종료했다.
- 선행 #11, #12만 깨끗하게 체크아웃하면 DB 선언이 없을 수 있어 pnpm --filter @ordo/database build 후 pnpm typecheck를 실행한다. 이번 PR은 타입 검사에서 필요한 패키지를 먼저 빌드한다.

## 미검증과 다음 작업
실제 직원·원격 DB·배포를 사용하지 않았다. Safari 실기기, 실제 클립보드, 현장 본인 확인, 운영 유효기간과 부하 검증은 남았다. 과거 직원 조회와 비밀번호 재설정은 별도 작업이다. 다음 개발 단위는 API-02 반복 가능 일정과 기간 예외다.

## 의존성과 병합 순서
선행 PR #12의 codex/api-01-invitations에서 분기했다. #12 병합 후 main과 차이를 다시 확인하고 사용자가 직접 병합한다. 이번 변경은 codex/api-01-web에 있다.

# 2026-12-21 · [API-01B] 직원 등록과 일회용 초대 발급·활성화

## 목적과 범위
IAM-07/10, ELM-01/02/06, CTR-01, SEC-02. apps/api/src/{identity,profile,workforce}.ts와 docs/api/api-01.md 및 packages/database/test/identity-flow.test.mjs를 변경했다. git log --stat 34adf0c..codex/api-01-invitations에서 확인한다.

- 직원 등록 시 관리자 권한과 모든 매장의 관리 범위를 확인한다. 선택한 계약, 소속, 감사 이력과 중복 방지 응답을 D1 배치로 기록하고 재시도 시 권한을 다시 확인한다. 미입력 계약은 비워 두고 색상 생략 시 임시 흑백값을 사용한다.
- 초대는 별도 요청으로 발급한다. 관리자 대상은 사업주로 제한한다. 재발급 시 이전 링크를 폐기한다. 링크 비밀은 해시만 저장하고 URL 조각으로 전달한다. OD-11 기간 설정이 없으면 발급하지 않는다.
- 활성화 시 PoC의 요청 제한과 DB-01의 원자적 계정 생성 루틴을 사용한다. 동시에 사용하거나 아이디가 중복되면 중간 결과가 남지 않는다.

## 검증 및 후속 작업
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 135/135 통과(계약 7, API 83, 로컬 D1 40, 웹 5). 본문 없는 발급 요청 처리 보완 후 API 빌드와 identity-flow 9/9 재통과. 동시 등록·활성화, 재사용과 만료, 권한 범위, 요청 제한과 신규 로그인까지 확인했다. 기존 테스트 풀 경고가 있다. 원격·운영·현장 검증은 하지 않았다. 다음 단계는 웹 등록 화면과 실제 브라우저 세션이다.

## 의존성과 병합 순서
선행 PR #11의 codex/api-01-session에서 분기했다. #11 병합 후 main과 차이를 다시 확인하고 사용자가 직접 병합한다. 이번 변경은 codex/api-01-invitations에 있다.

# 2026-12-21 · [API-01A] Better Auth 세션과 매장 범위 조회 연결

## 목적과 범위
IAM-01/03/04/05/07/10, SEC-02, ORG-01. apps/api/src/identity.ts의 createIdentityApi에서 DB-01과 같은 Better Auth 1.7.30과 어댑터를 사용한다. apps/api/package.json 및 pnpm-lock.yaml을 갱신했다. 변경 이력은 git log --stat 7d2cdbc..codex/api-01-session으로 확인한다.

- PoC df7772b를 확인하고 사용자명 로그인과 로그아웃만 허용했다. 최초 Origin, 설정한 출처, DB 요청 제한, Secure·HttpOnly 쿠키를 적용한다. 토큰과 내부 계정 정보는 응답 본문에서 제외한다.
- GET /api/v1/me와 /stores는 매 요청 활성 계정과 조직을 확인한다. 관리자 템플릿에 허용을 더하고 거부를 제외한다. 관리 매장과 직원 소속을 독립 조회하며 매장 목록은 ID 순으로 페이지를 나눈다.
- 명시적인 D1·출처·비밀 주입이 필요하다. 기존 미설정 Vite 서버는 health만 유지한다.

## 검증 및 후속 작업
pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 130/130 통과(계약 7, API 83, 로컬 D1 35, 웹 5). packages/database/test/identity-flow.test.mjs에서 로그인·로그아웃, 공개 가입 차단, 실패 응답과 제한, 복수 자격, 정지, 타 조직 제외를 확인했다. 기존 Cloudflare 테스트 풀 경고가 있다. 원격·운영 환경과 브라우저 실제 인증은 미검증이다. 다음은 직원 등록·초대와 브라우저 연결이다.

## 의존성과 병합 순서
선행 PR #10의 codex/ui-00-navigation에서 분기했다. #10 병합 후 main과 차이를 다시 확인하고 사용자가 직접 병합한다. 이번 변경은 codex/api-01-session에 있다.

# 2026-12-21 · UI-00 반응형 내비게이션

- AUTH-01/02, EMP-01/11/14 공통 요소, ADM-01/03, ORG-01, I18N-01/02. 선행 PR #9 기준 커밋과 변경 파일은 `git log --stat 014ad50..codex/ui-00-navigation`에서 확인한다.
- apps/web/src/ui/{header,workspace}.tsx, app.tsx, lib/api.ts, theme.css에서 공통 헤더·상태, 역할별 메뉴·모드 전환과 매장 선택을 구현했다. packages/i18n/src/{ko,fr,en}.ts, apps/web/{README.md,playwright.config.ts,test/navigation.spec.ts}, docs/design/DESIGN_DECISIONS.md와 이 기록을 갱신했다.
- Figma 플러그인 호출 한도 때문에 브라우저에서 R1 원본을 확인했다. 48rem 관리자 분기점과 모바일 추가 링크는 구현 제안이다. 개발 서버와의 충돌을 피하도록 Playwright에서 빌드된 앱을 preview로 검증한다.
- pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 126/126(계약 7, API 83, 로컬 D1 31, 웹 5), ORDO_CHROME_CHANNEL=chrome pnpm test:web 18/18 통과. Chrome에서 합성 계정으로 모드별 매장 분리, 권한 없는 직접 접근, 재시도 및 세션 만료, 키보드와 프랑스어, 320·390·768·1240px을 확인했다. 기존 Cloudflare 테스트 풀 이름 변경과 터미널 색상 설정 경고가 있다.
- API-01에서 실제 인증·세션과 서버 권한·매장 범위 검증을 연결한다. 업무 데이터와 출퇴근 동작, 모바일 Safari 및 현장 검증은 남았다. 운영 DB 접근과 배포는 수행하지 않았다.

# 2026-12-21 · WEB-00 반응형 인증 화면

- AUTH-01~04, IAM-01/07/08, ELM-02, I18N-01/02, NTF-04, DD-19. 선행 PR #8 기준 변경 커밋과 파일은 `git log --stat 3184a07..codex/web-00-auth`로 확인한다.
- apps/web에 React 기반 로그인·초대·비밀번호 재설정과 세션 상태, 전역 흑백 색상, 공통 폼, 같은 출처 API 클라이언트와 테스트를 추가했다. packages/i18n에는 한국어·프랑스어·영어를 추가했다. 루트 package.json, pnpm-lock.yaml, .gitignore, README.md, docs/development/foundation.md, docs/design/DESIGN_DECISIONS.md와 이 기록을 갱신했다.
- R1 로그인과 초대 화면을 390×810에서 대조했다. 넓은 화면은 최대 420px 중앙 정렬을 적용했다. 매장·직원 예시는 계정 설정 안내로 대체했다.
- pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 126/126(계약 7, API 83, 로컬 D1 31, 웹 5) 통과. 기존 Cloudflare 테스트 풀 이름 변경 경고가 있다. ORDO_CHROME_CHANNEL=chrome pnpm test:web 11/11 통과. 같은 탭에서 재설정 링크 교체 및 로컬 POST 오류를 수정하고 재검증했다. 320·390·768·1240px, 긴 프랑스어, 키보드, 테마 변경, health 응답과 오류 처리를 확인했다.
- API-00 health 외 실제 인증, 실기기 Safari, 현장 검증은 남았다. UI-00에서 직원·관리자 공통 내비게이션을 만들고 API-01에서 실제 인증과 권한별 이동을 연결한다.

# 2026-12-21 · DB-01 패키지 통합

- IAM-07/10, ELM-02, SEC-02, DAT-01, ATT-04, MNT-01. 선행 PR #7의 ff64535 기준. 변경 커밋과 파일은 `git log --stat ff64535..codex/db-01-integration`으로 확인한다.
- 검증한 bb733d0의 packages/database 전체를 가져왔다. 기존 SQL 4개와 소스는 원본과 동일하다. docs/database/tests/api-db.local.mjs는 packages/database/test/api-db.test.mjs로 옮겼다. 루트 package.json, pnpm-workspace.yaml, pnpm-lock.yaml, .gitignore를 통합했다. YAML 대조 결과 잠금 데이터는 두 버전의 합집합과 같았다.
- README.md, AGENTS.md, docs/development/{foundation,roadmap}.md, docs/database/tests/local-integration.md, PROGRESS.md를 갱신했다. [ADR 0004](docs/adr/0004-db-01-identity-and-history.md)와 [원본 검증 기록](docs/database/db-01-history.md)을 보존했다.
- pnpm install --frozen-lockfile, pnpm typecheck, pnpm build, pnpm test 121/121(계약 7, API 83, 로컬 D1 31), pnpm --filter @ordo/database parity(54개 테이블, 34개 인덱스, 124개 트리거), Python SQLite 14/14 및 API 계약 검증 통과. 인덱스에서 추출한 깨끗한 사본에서도 고정 설치와 전체 테스트·타입·스키마 검증을 재현했다.
- 기존 Cloudflare 테스트 풀의 지원 종료 경고가 있다. [원격 검증](docs/database/tests/remote-d1-2026-12-16.md)은 기존 결과를 사용했다. 운영 DB 이관, 실제 브라우저 인증, 매장 및 지속 부하 검증은 남아 있다. 다음은 WEB-00이며 API-01에서 업무 라우트에 인증과 DB를 연결한다.

# 2026-12-16 · DB-01 원격 테스트 전용 검증

- DAT-01, ATT-04, SCH-05/06, MCL-01~03, PERF-02. DB-01 bb733d0 기준. 변경 파일은 PROGRESS.md와 [D1 실행 기록](docs/database/tests/remote-d1-2026-12-16.md)이다. 커밋 목록은 `git log --oneline e9f8fd8..codex/db-01-disposable-test`로 확인한다.
- 격리 원격 D1에서 신규 설치·Time Travel 복원·가상 계정 업그레이드, 0행 및 후반 오류 롤백, 동시 출근 10건 중 1건 저장, 마감 잠금·재개방, 최대 500건 게시 및 마지막 항목 오류 시 전량 롤백을 확인했다. 테스트 DB 삭제 후 동일 ID 재조회에서 7404를 확인했다.
- 테스트 결과 기록만 변경했다. 제품 배포와 DB-01 병합은 수행하지 않았다. 500건 게시의 읽기 231,757행은 추가 검토 대상이다. 앱 Worker CPU·지속 부하·실매장 동작 및 운영 한도는 미검증이다.

# 2026-12-16 · DB-01 로컬 통합 검증

- ELM-02, IAM-07/10, SEC-02, DAT-01. API ebb1489와 DB bb733d0의 격리 사본. 변경 파일은 docs/database/tests/api-db.local.mjs, [재현 문서](docs/database/tests/local-integration.md), PROGRESS.md다. 커밋은 `git log --oneline ebb1489..codex/db-01-local-verification`으로 확인한다.
- 최초 offline 설치는 임시 저장소 캐시 누락으로 실패했다. 임시 폴더에만 결합 잠금 파일 생성 후 frozen 설치, 타입 검사, 빌드, 스키마 대조(54개 테이블, 34개 인덱스, 124개 트리거), SQLite 14/14, pnpm test 121/121(계약 7, API 83, DB 30, 통합 1) 통과. 기존 workerd 테스트 풀의 지원 종료 경고가 있다.
- 합성 초대 활성화부터 Better Auth 쿠키, 보호 요청, 원자적 저장·재시도, 퇴사 후 세션 거부를 확인했다. 제품 경로와 DB 원본은 변경하지 않았다. 브라우저 검증과 승인된 격리 원격 D1 검증은 남아 있다. DB-01 병합은 보류하며 WEB-00은 병행 가능하다.

# 2026-12-15 · API-00 공통 기반 완료 및 계약 검증

- MNT-01, DAT-01, OBS-01, I18N-01. 선행 PR #4의 b6e1ce1에서 분기했다. 커밋은 `git log --oneline b6e1ce1..codex/api-00-contract-parity`로 확인한다.
- packages/contracts/{package.json,scripts/generate.mjs,src/dto.ts,src/index.ts,test/parity.test.mjs}에 OpenAPI 기반 Zod DTO 92개와 타입, 생성물 및 구조 일치 검사 추가. 목록 커서를 1–2048자로 통일했다. docs/api/{README.md,api-00.md,conventions.md,endpoints.md,openapi.json,validate_contract.py,validation.txt}, docs/development/foundation.md, PROGRESS.md에 health와 ID·ETag·오류 계약, 작업 범위를 반영했다.
- pnpm install --frozen-lockfile, pnpm --filter @ordo/contracts generate, pnpm typecheck, pnpm test(계약 7/7 및 API 83/83), pnpm build 통과. 비교 과정에서 Notification.params의 문자열 키 표현과 기간 예외의 필수 쿼리 두 개를 구분해 검증하도록 수정했다.
- docs/api/validate_contract.py 통과(111개 작업, 84개 경로, 92개 DTO, 기능 ID 69/69). docs/database/tests/test_reference_schema.py 14/14 통과. 로컬 Miniflare에 빌드된 앱을 연결해 health 200과 미구현 110개 작업의 JSON 404, 요청 ID 및 no-store를 확인했다.
- 구조 검증과 업무 동작 검증은 별개다. 실제 인증 쿠키와 세션, 권한·DB 원자성, 원격 Worker 및 D1은 미검증이다. WEB-00은 시작 가능하다. API-01에서 DB-01과 실제 인증 어댑터를 연결해 업무별 검증을 진행한다.

# 2026-12-15 · API-00 인증 어댑터와 공통 오류 처리

- IAM-07/10, SEC-02, PRV-01, OBS-01, I18N-01. PR #1~3 병합 후 main 3ece9d3에서 분기했다. 커밋은 `git log --oneline 3ece9d3..codex/api-00-session-errors`로 확인한다.
- auth-poc df7772b 및 DB-01 bb733d0의 계정 연결 조건을 대조했다. apps/api/src/access.ts, apps/api/test/access.test.ts, packages/contracts/src/index.ts, docs/api/api-00.md, PROGRESS.md 변경. 매 요청 세션과 계정·조직 상태, 대상 범위와 기능 권한을 검사하는 미들웨어 및 공유 오류 파서를 추가했다.
- pnpm install --frozen-lockfile은 샌드박스 DNS 오류 후 재실행 통과. pnpm typecheck, pnpm test 83/83(신규 30), pnpm build, docs/api/validate_contract.py 통과. 빌드된 errorStatus와 docs/api/errors.md 42개 코드 및 상태가 일치했다.
- 로컬 Miniflare의 임시 보호 라우트와 합성 어댑터로 범위 밖 404, 기능 거부 403, 의존성 장애 503, 정상 사용자 200, 세션 취소 후 401 확인. 실제 Better Auth 쿠키·세션 취소, DB-01 조회 및 권한 SQL, 원격 Worker/D1은 미검증이다.
- 다음 작업은 Zod와 OpenAPI 계약 대조 및 WEB-00 클라이언트 연계다. API-01에서 실제 세션과 DB 어댑터를 연결하고 교차 매장 권한을 검증한다.

# 2026-12-14 · API-00 동시 수정 방지와 재시도 충돌

- IAM-10, SEC-02, DAT-01, ATT-04. 기준은 PR #2의 692c8f6이며 커밋 목록은 `git log --oneline 692c8f6..codex/api-00-write-guards`로 확인한다.
- apps/api/src/write-guards.ts에 범위별 ETag, 필수 헤더 조합 3종, 권한 확인 후 성공 기록 재생과 경합 처리를 추가했다. apps/api/test/write-guards.test.ts에 합성 저장소와 Hono 테스트를 추가했다. packages/contracts/src/index.ts, docs/api/api-00.md, docs/api/validate_contract.py, PROGRESS.md를 갱신했다.
- pnpm typecheck, pnpm test 53/53(신규 19), pnpm build, docs/api/validate_contract.py 통과. 계약 110개 중 헤더 대상 46개(버전만 17, 키만 14, 둘 다 15). 두 요청을 저장 직전에 동기화해 동일·변경 요청, 다른 키, 권한 철회 시 한 건만 반영됨을 확인했다.
- 별도 로컬 Miniflare 임시 라우트와 가상 저장소에서 GET 2회 사이 POST 6회(428, 400, 201, 201 재생, 409, 412)를 확인했다. 버전은 1에서 2로 한 번만 변경됐다.
- 실제 업무 라우트 및 인증 연결, DB-01 원자적 배치·중복 키·롤백·보존 기간, 원격 Worker/D1은 미검증이다. 다음 단계에서 인증 어댑터와 오류 파서를 준비하고 DB-01 통합 후 실제 저장소 경합을 재검증한다.

# 2026-12-14 · API-00 요청 출처와 본문 한도

- IAM-07/10, SEC-02, DAT-01. 기준 e9ba9e9, 작업 브랜치 `codex/api-00-request-guards`. 커밋은 `git log --oneline e9ba9e9..codex/api-00-request-guards`로 확인한다.
- apps/api/src/index.ts, request-guards.ts, apps/api/test/api.test.ts, packages/contracts/src/index.ts, docs/api/{api-00.md,conventions.md,errors.md,openapi.json}, PROGRESS.md 변경. 쿠키 유무와 무관하게 동일 출처를 요구하고 선언값과 실제 바이트를 검사한다. 파싱 전 메모리 사용을 제한하기 위해 초기 한도를 1 MiB로 정했다.
- pnpm typecheck, pnpm test 34/34, pnpm build 통과. docs/api/validate_contract.py 정적 검증 통과(110개 작업, 83개 경로, 92개 DTO, 요구사항 69/69). 별도 로컬 Miniflare에서 빌드 결과에 임시 JSON 처리기를 연결해 Origin 누락·불일치 403, 정상 전달 200, 한도 초과 413을 확인했다. 테스트용 경로는 배포 코드에 없다.
- 미검증 범위는 실제 Better Auth, 배포 도메인 제한, 원격 Worker와 D1이다. 다음 단계에서 ETag 428/412 및 재시도 충돌 409를 다룬다. 인증 어댑터 연결 시 실제 첫 로그인과 세션 동작을 다시 확인한다.

# 2026-12-14 · 개발 기준선

**로컬 개발 착수 가능** · [작업 지침](docs/development/foundation.md). 제품 문서와 디자인 R1의 기준은 426c650이다. 이 브랜치의 변경 목록과 커밋은 `git log --oneline --stat 426c650..HEAD`로 확인한다.

## 출처와 범위

- api-foundation은 d59b05c 초기 상태였다. codex/ordo-v04-ux(5043e09)에 미커밋 API-00이 있어 apps/api, packages/contracts, docs/api/api-00.md 및 루트 pnpm·TS 설정을 독립 사본으로 가져왔다. 원본 워크트리에 이후 변경이 있으면 이 사본과 대조한다.
- API 전용 v0.4 ZIP에서 docs/api, API ADR 및 Web Push 보고서를 반영했다. docs/product, docs/adr/0005-api-contract.md와 API 초안에 IAM-07/09, ELM-02, AVL-03/05, SCH-02/05/06 결정을 반영했다. API 계약 후보는 0.4.1이다.
- API-00의 공통 오류 messageKey·details, 422, 목록 meta.nextCursor, 요청 키 최소 길이 및 no-store를 맞췄다. 실행 라우트는 GET /api/v1/health 하나다. 원본 테스트용 items 라우트는 테스트에서만 등록한다. MNT-01, I18N-01/02, PRV-01, OBS-01, SEC-02, DAT-01 관련.
- README, AGENTS, docs/development, docs/results 및 .gitignore에 개발 진입점, 파일 소유 범위와 검증 절차를 정리했다. 다른 에이전트의 작업과 DB 마이그레이션은 원본에서 유지했다.

## 실행 결과

| 대상 | 실제 결과 |
|---|---|
| API-00 사본 | 최초 오프라인 설치 시 캐시 경로 오류. pnpm install --frozen-lockfile로 복구, 변경 전 pnpm test 15/15 |
| 현재 브랜치 | pnpm typecheck, pnpm build 통과. pnpm test 17/17. 빌드된 app.fetch() 호출 200, no-store 및 status ok |
| API 계약 | python docs/api/validate_contract.py 통과. Python 가상환경 jsonschema 4.26.0. 경로 83, 도메인 작업 110, DTO 92, 기능 ID 69/69, 유효 12개·무효 5개 예제 및 경로 목록 대조. 전체 OpenAPI 적합성 및 Zod 일치 검증은 후속 |
| 참조 SQL | python3 docs/database/tests/test_reference_schema.py 14/14 |
| 격리 통합 연습 | bb733d0의 packages/database, DB 문서, workspace 설정·lock을 임시 폴더에 추출하고 이 브랜치 API·계약과 루트 manifest를 복사했다. 최초 offline 캐시 부족 후 pnpm install --no-frozen-lockfile 및 frozen 재설치 성공. pnpm typecheck, pnpm build 통과. pnpm test에서 API 17/17, workerd DB 30/30. pnpm --filter @ordo/database parity 통과(54 테이블, 34 인덱스, 124 트리거). 기존 workerd 플러그인 지원 종료 경고 |

## 미검증 및 후속

API-00의 Origin·요청 크기·인증 어댑터·ETag·멱등 재실행·도메인 DTO와 WEB-00의 앱 구조가 다음 작업이다. DB와 API의 동시 패키지 실행까지만 검증했다. 업무 API와 DB의 종단 간 실행, 원격 D1 병합 조건, 실제 기기 Push 수신과 매장 운영 검증은 남아 있다. 원격 브랜치는 로컬 추적 정보만 참고했다.

## 2026-12-22 · 한 매장 네트워크 비교 기록

ORG-03, ATT-01, OD-05. docs/results/poc-status.md와 PROGRESS.md에 사용자 관찰을 기록했다. Wi-Fi 재접속·다른 사용자 주소 일치, 4G 주소 차이를 확인했다. 문서 변경만 수행했다. git diff --check 통과. 앱 테스트와 원격 요청은 실행하지 않았다. 이 매장은 별도 손님용 Wi-Fi가 없어 손님망 비교는 해당 없다. 다음은 다른 날짜와 매장 간 비교 및 서버 검증이다. 커밋은 git log --oneline 3ece9d3..codex/store-wifi-check 참조.
