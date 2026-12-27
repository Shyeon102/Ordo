# Ordo 개발 기준선 · 2026-12-14

작업 시작점은 로컬 브랜치 `codex/development-baseline`이다. 새 작업은 이 브랜치의 검증된 커밋에서 독립 워크트리로 시작한다. 기존 Orca 워크트리의 브랜치를 변경하지 않는다. 현재 검증은 [PROGRESS](../../PROGRESS.md)에 기록한다.

## 공통 입력과 작업 경계

1. [PRD](../product/prd.md), [제품 규칙](../product/business-rules.md), [최신 결정](../design/MVP_REVISION.md), [미결 정책](../product/open-decisions.md)을 먼저 확인한다.
2. [HTTP 규약](../api/conventions.md), [전체 계약](../api/openapi.json), [업무 흐름](../api/workflows.md), [오류](../api/errors.md)를 따른다. 현재 실행 가능한 경로는 [API-00](../api/api-00.md)에 명시한다.
3. 화면은 [인벤토리](../design/SCREEN_INVENTORY.md)의 ID로 연결하고 [디자인 시스템](../design/DESIGN_SYSTEM.md)의 v0.3 관찰값을 사용한다. R1은 사용자 검토 중이다. 화면의 예시 데이터와 권한 조합을 운영 기본값으로 옮기지 않는다.
4. 루트 manifest, pnpm-workspace.yaml, tsconfig.base.json, pnpm-lock.yaml 변경은 통합 담당자가 모아서 처리한다. 패키지별 의존성은 해당 담당자가 선언한다. 잠금 파일 충돌은 양쪽 manifest 확인 후 pnpm 12.26.0으로 다시 생성하고 frozen install로 확인한다. 각 작업의 변경 파일, 검증 명령과 결과, 미검증 사항을 작업별 PROGRESS에 기록한다.

## 바로 시작할 작업

| 작업 | 소유 경로와 입력 | 완료 기준 |
|---|---|---|
| API-00 공통 기반 완료 | apps/api, packages/contracts, docs/api. IAM-07/10, SEC-02, DAT-01 | 기존 health·검증기 재사용. 요청 본문 한도와 Origin 검증, 인증 어댑터 경계, ETag 428/412, 재시도 충돌 409, 안전한 오류 파서와 도메인 코드, Zod/OpenAPI 일치 검사. 미구현 경로 404 유지. 로컬 Worker에서 검증했다. 실제 Better Auth 및 DB 연결 검증은 API-01에 남는다. |
| WEB-00 | apps/web, packages/i18n. IAM-01/07, I18N-01/02, NTF-04 | React/Vite, Router, Query, i18next, Tailwind와 shadcn/ui 설정. ko/fr/en 언어 변경과 접근 가능한 폼, 인증 대기·만료·권한 거부 화면. 로컬 health 요청에서 같은 출처, no-store, 오류 및 요청 ID 확인. 업무 성공 모의 응답은 테스트에서만 사용한다. |
| UI-00 | WEB-00에서 앱 구조 확정 후 apps/web/src/ui 전담. AUTH-01/02, EMP-01/11/14 | 기존 모바일 헤더·탭, 데스크톱 메뉴, 입력·버튼·상태 재사용. 390×810, 1240×785와 좁은 화면에서 키보드·긴 프랑스어·줄바꿈 검수. 디자인 피드백은 해당 요소에 반영한다. |
| QA-00 | tests 및 CI. AC-01–07, AC-26 | 깨끗한 설치에서 타입·테스트·빌드와 두 Python 검사 재현. 웹 진입점이 생기면 Playwright로 첫 로그인·권한 거부·기간 예외를 합성 데이터로 검사한다. 외부 발송 및 배포 단계는 제외한다. |

WEB-00은 DB-01 통합 전에 착수할 수 있다. 공용 DTO는 API-00이 관리한다. WEB-00에서 직접 DB를 참조하지 않는다. 개발용 인증 대체 경로를 공개 앱에 추가하지 않는다.

## DB-01 통합 준비

기준 커밋은 Shyeon102/Ordo의 bb733d0이다. DB-01 담당자가 packages/database와 마이그레이션을 소유한다. 앞선 원격 D1 검증 조건은 [DB 인계서](../database/implementation-handoff.md)를 따른다. 병합 전 승인된 격리 환경에서 새 설치와 업그레이드, 0행 assertion 및 후반 실패 rollback, 동시 IN, 마감 잠금과 공개 크기 한계를 확인한다.

- 실제 통합 시 공통 README, AGENTS, .gitignore, PROGRESS는 양쪽 내용을 대조한다. DB 검사 기록은 별도 이력으로 보존한다. DB ADR 0004와 API ADR 0005를 유지한다. DB 쪽 allowBuilds의 esbuild 및 workerd 설정과 양쪽 루트 스크립트를 반영한다.
- 초대 발급·재발급 시 INVITED 사용자의 invitation_id 연결을 같은 트랜잭션에서 관리한다. 활성화는 서버가 토큰으로 사용자와 조직을 찾고 조직 버전을 먼저 읽어 재검증한 후 activateInvitation에 위임한다. 외부 입력으로 userId나 권한을 받지 않는다. 사용자명 충돌 시 초대 소모도 롤백해야 한다.
- readVersion 이후 접근 범위와 상태를 읽고 guardedWrite 안에서 조건부 단일 행 변경 직후 requireChange를 실행한다. 세션의 역할만으로 허가하지 않는다. 기간 예외는 모든 날짜와 감사 로그를 원자적으로 기록한다. availabilityCoverage는 현지 하루 구간만 처리하므로 자정 및 DST 구간은 호출자가 나눈다.
- publishDrafts는 공개 포인터 교체 도우미다. 완전한 기간과 직원 자격·소속·가능 시간·다른 매장 중복을 검사한 뒤 호출한다. 사전 검사와 최종 게시가 같은 규칙을 사용해야 한다.
- currentReport는 report.read와 현재 승인본을 검사한다. 계약의 export.download 및 과거 승인본 조회를 연결하기 전에 권한과 역사적 출처 범위를 조정한다. assertClosingTotals의 입력으로 전달하는 기간 연결과 전체 매장 집합의 완전성은 서비스가 보장한다.

## 첫 사용자 시나리오

API-01은 API-00, DB-01 및 인증 어댑터 검증에 의존한다. 합성 관리자 로그인 → 담당 매장 선택 → 직원 등록 → 일회용 링크 발급 → 직원 아이디·비밀번호 직접 설정 → 로그인 → /me 및 홈까지 연결한다. 최초 로그인 Origin 거부, 초대 만료·재사용·이름 충돌, 계정 정지, 매장 간 접근 거부, 이중 자격을 확인한다.

API-02의 첫 단위에서 반복 일정과 기간 예외 적용·삭제, 충돌 시 공개본 보존을 검증하면 첫 마일스톤을 완료한다. 이어 게시 전 서버 검사와 재공개를 구현한다. API-03 근태 → API-04 계산 → API-05 마감·Excel 순서다. API-06 인박스는 API-01과 이벤트 계약 이후 병행 가능하다. 실제 푸시, 현장 네트워크, 계산 정책, 정산 양식은 별도 검증한다.
