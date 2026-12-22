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
