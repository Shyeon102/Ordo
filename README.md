# Ordo — Product specification

버전: 0.3 (물리 스키마 초안) | 2026-12-13 | 개발 기준선 (현장 검증 및 기술 PoC 조건부)

Ordo는 레스토랑 스케줄 및 근태 관리 도구다. 현재 4개 매장에 집중하고 장기적으로 SaaS로 발전할 수 있도록 핵심 도메인을 분리한다.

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

상태: **확정** = 사용자 합의, **제안** = 이전 논의의 설계안 또는 이번 정리에서 추가한 안, **미결** = 확인 필요. 별도 표시가 없는 세부 구현은 제안으로 취급한다. 상충 시 최신 사용자 결정이 우선하며 미결 사항은 임의로 확정하지 않는다. 기술 스택 및 논리 모델은 docs/architecture와 docs/database 참조. 물리 스키마 후보는 v0.3에 추가했다. API 및 실제 구현은 후속 단계다.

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
- [ADR 0003](docs/adr/0003-physical-schema-and-poc-decisions.md)

로컬 검증: `python docs/database/tests/test_reference_schema.py`. 이 SQL은 운영 migration이 아니다. Auth PoC 원본 스키마 연결과 Drizzle/workerd 검증은 남아 있다. 기존 제품 요구사항 및 OD-01~15 유지.
