# ORDO — Product Requirements Document v0.2

2026-12-13 | 제품 정의 기준선 | 일부 운영 정책 미결

## 1. 제품 및 범위
현재 4개 레스토랑의 스케줄, 근태, 월별 근무시간 정산을 통합한다. 장기 SaaS 가능성을 유지하지만 실제 내부 업무에 최적화한다. 별도 네이티브 앱 없이 반응형 Web/PWA를 제공한다.

## 2. 사용자
Super Admin(사업주): 조직/관리자/권한 관리. Admin: 실장, 매니저, 부매니저 등 권한 템플릿 및 개별 권한에 따른 업무. Employee: 근무자 자격을 가진 계정. 매니저와 부매니저는 근무자이기도 하며 실장은 스케줄 대상이 아니다. 관리 매장과 근무 매장은 독립적이다.

## 3. MVP 모듈
| 모듈 | 범위 | 요구사항 |
|---|---|---|
| Identity & Access | 초대, 인증, 권한 템플릿/개별 예외 | IAM |
| Organization | 조직, 매장, 네트워크 | ORG |
| Employee | 입퇴사, 계약, 소속 | ELM, CTR |
| Availability | 반복 일정, 예외, 수정 이력 | AVL |
| Scheduling | 주간/월간, 템플릿, 공개 | SCH, SHT |
| Attendance | 개인 스마트폰 IN/OUT, 매장 검증 | ATT |
| Work Rules | 식사시간, 실제 시간, 계약 비교 | WRE |
| Exceptions | 누락, 보정, 수정 요청 | EXC |
| Monthly Closing | 매장별 검토, 제출, 승인 | MCL |
| Export | 매장별/전체 Excel | EXP |
| Notification | 앱 내부/PWA push | NTF |
| System | 다국어, 개인정보, 백업, 감사 | NFR |

## 4. 제외
구독·결제·셀프 온보딩·고객사 브랜딩, 화면/보고서 빌더, 급여·수당 금액·세금·사회보험 계산, AI 자동 배치, 지문 기기/외부 캘린더 연동, GPS/생체 인증, 오프라인 출퇴근, 네이티브 앱, 전자계약, 복잡한 휴가 승인, 마이크로서비스/Kubernetes.

## 5. 출시 조건 [제안]
- 핵심 acceptance tests 통과, 권한 우회 및 매장 간 무단 접근 차단.
- 실제 매장 네트워크 검증 및 직원 기기 테스트, 실패 시 수정 요청 경로 검증.
- 계산 정책/계약 환산/Excel 양식 확인 및 실제 정산 대조.
- 개인정보 처리 및 보관 정책 확인, 백업 복구 테스트, 담당자 운영 안내.
- 3개 언어의 핵심 화면 및 알림 검증.
- 무료 인프라 목표가 안정성을 훼손하면 운영자와 비용 조정.

## 6. 문서 참조
상세 기능은 functional-requirements.md, 계산/권한 불변 조건은 business-rules.md, 품질 목표는 non-functional-requirements.md, 미결 항목은 open-decisions.md, 테스트는 acceptance-tests.md 참조. 기술 스택 및 논리 ERD는 별도 문서 참조. 물리 스키마 v0.3, API v0.4.1 초안 및 R1 화면은 [개발 기준선](../development/foundation.md)에서 연결한다. [2026-12-14 변경 결정](../design/MVP_REVISION.md)이 이전 초안보다 우선한다.
