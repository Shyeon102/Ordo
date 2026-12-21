# Ordo — Product specification

버전: 0.4.1 (개발 기준선) | 2026-12-14 | 개발 기준선 (현장 검증 및 기술 PoC 조건부)

Ordo는 레스토랑 스케줄 및 근태 관리 도구다. 현재 4개 매장에 집중하고 장기적으로 SaaS로 발전할 수 있도록 핵심 도메인을 분리한다.

## 개발 시작

[개발 작업과 의존성](docs/development/foundation.md) · [검증 기록](PROGRESS.md) · [API 계약](docs/api/README.md) · [R1 화면 목록](docs/design/SCREEN_INVENTORY.md) · [최신 제품 결정](docs/design/MVP_REVISION.md)

Node 26.14.0과 pnpm 12.26.0에서 검증했다. 저장소 루트에서 아래 명령을 실행한다.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @ordo/database parity
python3 docs/database/tests/test_reference_schema.py
python3 docs/api/validate_contract.py
```

마지막 검사에는 Python 패키지 jsonschema가 필요하다. 별도 가상환경에서 4.26.0을 사용했다. 루트 `pnpm test`는 전체 빌드 후 API·계약·로컬 D1·웹 단위 테스트를 실행한다. Cloudflare 로그인이나 운영 환경 변수는 필요하지 않다.

화면만 볼 때는 루트에서 `pnpm dev`를 실행한다. 로컬 D1에서 가상 관리자 로그인과 직원 초대까지 확인하려면 대화형 터미널에서 `pnpm dev:local`을 실행한다. [인증 화면과 테마 설정, 브라우저 테스트](apps/web/README.md)를 참고한다.

## 읽는 순서

1. [AGENTS.md](AGENTS.md) — 개발 에이전트 작업 규칙
2. [PRD](docs/product/prd.md) — 범위 및 출시 기준
3. [Vision](docs/product/vision.md) — 목적과 원칙
4. [Business process](docs/product/business-process.md) — 업무 흐름
5. [Functional requirements](docs/product/functional-requirements.md) — 기능 명세
6. [Business rules](docs/product/business-rules.md) — 불변 조건 및 검증 예시
7. [NFR](docs/product/non-functional-requirements.md) — 품질 요구사항
8. [Open decisions](docs/product/open-decisions.md) — 미결 사항
9. [Acceptance tests](docs/product/acceptance-tests.md) — 출시 검증
10. [ADR](docs/adr/0001-internal-first.md) — 제품 전략 결정

상태: **확정** = 사용자 합의, **제안** = 이전 논의의 설계안 또는 이번 정리에서 추가한 안, **미결** = 확인 필요. 별도 표시가 없는 세부 구현은 제안으로 취급한다. 상충 시 최신 사용자 결정이 우선하며 미결 사항은 임의로 확정하지 않는다. 기술 스택 및 논리 모델은 docs/architecture와 docs/database 참조. 물리 스키마 후보는 v0.3에 추가했다. 도메인 API는 초안이며 현재 구현 경로는 GET /api/v1/health다.

## v0.2 추가 문서
- [기술 스택](docs/architecture/technical-stack.md)
- [논리 데이터 모델](docs/database/logical-model.md) 및 [ERD PDF](docs/database/Ordo_Integrated_ERD_v0.2_Draft.pdf)
- [개발 및 현장 검증 계획](docs/development/roadmap.md)
- [PoC 현황](docs/results/poc-status.md)
- [ADR 0002](docs/adr/0002-domain-and-stack.md)

## v0.3 추가 문서
- [Physical schema](docs/database/schema.md) · [SQL reference](docs/database/reference-schema.sql)
- [Constraints](docs/database/constraints.md) · [Indexes](docs/database/indexes.md) · [Transactions](docs/database/transactions.md)
- [Orca DB-01 handoff](docs/database/implementation-handoff.md) · [Local test results](docs/database/tests/results.txt)
- [ADR 0003](docs/adr/0003-physical-schema-and-poc-decisions.md) · [ADR 0004](docs/adr/0004-db-01-identity-and-history.md)
- [DB-01 패키지](packages/database/README.md) · [로컬 통합 검사](docs/database/tests/local-integration.md) · [격리 원격 D1 검증 기록](docs/database/tests/remote-d1-2026-12-16.md)

로컬 검증: `python docs/database/tests/test_reference_schema.py`. 이 SQL은 운영 migration이 아니다. DB-01의 로컬 검증과 원격 검증 조건은 PROGRESS.md에 기록했다. 기존 제품 요구사항 및 OD-01~15 유지.
