# AGENTS.md — Ordo

## 작업 전
- README와 PRD, 관련 기능 ID, business-rules, open-decisions를 읽는다.
- 작업 범위, 관련 요구사항 ID, 완료 조건을 명시한다. 미결 정책을 사실로 간주하지 않는다.
- Orca 등 병렬 에이전트 환경에서는 작업별 브랜치/워크트리를 권장한다. Orca에서 작업별 Worktree를 사용한다.

## 구현 원칙
- Internal-first, YAGNI, KISS. 현재 매장 요구 우선, 데이터/정책/UI 경계 분리.
- 원본 근태 덮어쓰기 금지. 정책·계약·정산 버전 및 변경 이력 보존.
- 서버에서 사용자 권한과 매장 범위를 모두 검증. 기본 거부. UI 숨김만으로 권한 제어 금지.
- 실제 근태와 예정 근무 구분. 급여 계산, 비자 법규 자동 판단, 임의의 법적 초과근무 공식 구현 금지.
- 인증 비밀, 직원 실데이터를 저장소, 테스트 fixture, 에이전트 프롬프트에 넣지 않는다. 가상 데이터만 사용.
- 기존 사용자 변경을 덮어쓰지 않는다. 파괴적 migration, 운영 DB 접근, 실제 알림 발송, 배포는 별도 승인 없이 수행하지 않는다.

## 협업
- 한 작업은 명확한 모듈/파일 범위를 가진다. 공용 스키마, 인증, 계산 엔진 변경은 선행 조율한다.
- 충돌 시 다른 작업을 임의로 되돌리지 말고 보고한다. 공용 계약 변경은 명세 및 테스트를 함께 수정한다.
- 요구사항 변경은 문서에 먼저 반영하고 변경 이유 및 영향 범위를 기록한다. 중요한 기술 결정은 docs/adr에 남긴다.
- 작업 완료 시 변경 파일, 요구사항 ID, 테스트 실행 결과, 미검증 사항, 후속 작업을 기록한다. 테스트하지 않은 것을 통과했다고 표시하지 않는다.
- 프로젝트별 실제 빌드/테스트 명령은 스택 확정 뒤 이 파일에 추가한다.

## v0.2 실행 지침
- docs/architecture/technical-stack.md, docs/database/logical-model.md, docs/development/roadmap.md를 참고한다.
- 현장 미확정 정책은 설정 또는 명시적 미지원으로 처리하며 실제 기본값을 추정하지 않는다.
- 인증 PoC는 배포 검증을 보고했으나 운영 CPU/보안 검증 및 요금제 결정 전 실제 운영 전환 금지. 공개 PoC 및 실제 계정 데이터 사용 금지.
- 작업별 PROGRESS.md에 테스트 결과와 다음 작업을 남긴다. 명령은 실제 저장소 구성 후 확정한다.

## v0.3 DB 구현
- docs/database/implementation-handoff.md, constraints.md, transactions.md를 읽는다. reference-schema.sql은 로컬 SQLite 검증 후보로만 취급한다.
- 실제 auth-poc schema를 확인하기 전 라이브러리 migration을 재작성하지 않는다. 공용 스키마 담당자는 한 명으로 제한한다.
- 조건부 UPDATE 0행은 오류가 아니다. 원자적 상태 assertion 및 D1 rollback 검증 필수. Drizzle raw parameterized batch 문제 패턴 금지.

## v0.4.1 개발 기준선
- 작업 시작 시 docs/development/foundation.md, docs/design/MVP_REVISION.md, docs/api/api-00.md 및 PROGRESS.md 확인. 공용 루트와 잠금 파일은 통합 담당자가 조정한다.
- 루트에서 pnpm install --frozen-lockfile, pnpm typecheck, pnpm test, pnpm build 실행. 계약 변경 시 python3 docs/api/validate_contract.py (jsonschema 필요), DB 참조 검증은 python3 docs/database/tests/test_reference_schema.py 실행.
- DB-01은 packages/database에 통합했다. 루트 pnpm test가 전체 빌드 후 로컬 D1 통합 테스트를 실행한다. DB 변경 시 pnpm --filter @ordo/database parity로 SQL과 Drizzle 매핑을 대조한다. 원격 테스트는 별도 승인이 필요하다. 원본 워크트리의 미커밋 API-00 사본과 이 브랜치를 중복 적용하지 않는다.

## Git 및 PR 작업 방식
- 각 작업 또는 스텝은 별도 codex/ 브랜치에서 진행하고 검증 후 커밋, push, Draft PR 생성까지 수행한다. 사용자가 검토하고 직접 병합한다.
- PR에는 목적, 관련 요구사항, 변경 범위, 주요 결정, 검증 명령과 실제 결과, 미검증 사항, 의존 PR과 병합 순서를 한국어로 작성한다.
- 독립 작업은 최신 main에서 시작한다. 선행 PR이 필요한 경우 해당 브랜치에서 분기하고 그 브랜치를 대상으로 변경분만 검토한다. 선행 병합 후 main 대상과 차이를 다시 확인한다.
