# ORDO — Design System

> Baseline: Product Spec v0.4 API Draft (2026-12-13), 디자인 문서 초안 2026-12-14. C=확정 요구사항, P=설계 제안, O=미결. 2026-12-14 R1에서 기존 v0.3 프레임과 제작 코드를 확인했다. 신규 디자인 승인 대기. [MVP 결정](MVP_REVISION.md)이 초기 초안보다 우선한다.

## 1. 기준과 범위
- 기존 승인 Figma 프레임/컴포넌트/Variables/Styles가 시각적 기준이다. `Ordo v0.4 추가화면`은 기능 누락 확인용이며 스타일 기준이 아니다.
- 기존 프레임을 복제하여 신규 화면을 만들고 원본을 보존한다. 새로운 색상, 폰트, 그림자, 네비게이션을 임의 채택하지 않는다.
- React PWA, 직원 mobile-first, 관리자 responsive/desktop-first 제안. 관리자와 직원은 동일 계정에서 모드 전환. 한국어/프랑스어/영어 지원.
- C: 직원별 색상은 모든 매장에서 동일, 실제 배정은 직원 색상, 시간 템플릿 색상은 선택 메뉴에 사용. 색상만으로 상태를 전달하지 않는다.
- P: 실제 운영에 필요한 정보 중심, 출퇴근과 다음 근무가 쉽게 보이고 스케줄 편집이 Sheets보다 효율적이어야 한다. 그래프나 카드 장식은 필요에 따라 최소화한다.

## 2. 원본 Figma에서 추출할 토큰
| 항목 | 값 | 확인 근거 |
|---|---|---|
| 브랜드 primary/secondary/accent | 미확인 | 원본 Variables/Styles + 프레임 |
| page/surface/elevated 배경, text/muted/border | 미확인 | 원본 |
| success/warning/error/info, disabled/focus | 미확인 | 원본 |
| 직원 색상 팔레트/템플릿 팔레트 | 미확인 | 원본 색상 선택 컴포넌트 |
| font family 및 한/불/영 fallback | 미확인 | Text Styles |
| font size/weight/line-height/letter-spacing | 미확인 | Text Styles |
| spacing scale, page gutter, grid gap | 미확인 | Auto Layout |
| radius, border width, shadow/elevation | 미확인 | component properties |
| icon set/size/stroke | 미확인 | component instances |
| desktop/mobile width, breakpoint, safe area | 미확인 | 실제 프레임 및 반응형 규칙 |
| dark mode | 미확인 | 기존 mode가 있는 경우만 유지 |

값을 채울 때 Figma 파일 링크, page/frame/node ID, variable/style 이름, 실제 값, 추출일, 확인자를 함께 기록한다. HEX 값을 추측하지 않는다. 기존 화면끼리 다르면 승인된 화면과 variant를 비교하고 충돌을 보고한다.

## 3. 컴포넌트 계약 (모양은 원본에서 추출)
| 컴포넌트 | 필요한 상태/기능 | 시각적 규격 |
|---|---|---|
| App shell / Header / Sidebar / Bottom navigation | 직원/관리자 전환, 권한별 항목, 매장 전환 | 미확인 |
| Button / Icon button | primary, secondary, destructive, disabled, loading, focus | 미확인 |
| Input / Select / Date / Time | label, helper, invalid, disabled, keyboard | 미확인 |
| Card / List / Table | empty/loading, row detail, scope redaction | 미확인 |
| Schedule grid / Shift cell | 직원명, 색상, 시간, draft/published/conflict | 미확인 |
| Shift template picker | 이름/시간/템플릿 색상, 직접 시간 입력 | 미확인 |
| Availability editor | 종일/불가/복수 시간대, 날짜 예외 | 미확인 |
| Attendance action | IN/OUT, checking, denied, uncertain, confirmed | 미확인 |
| Status indicator | 텍스트+색상/아이콘, 잠정/확정 구별 | 미확인 |
| Dialog / Bottom sheet / Dropdown | 확인, 취소, 오류, focus 복귀 | 미확인 |
| Inbox row / Toast / Inline alert | 읽음, 링크, 실패, 재시도 | 미확인 |
| Permission editor | 상속/ALLOW/DENY, 최종 권한, 매장 범위 | 미확인 |

## 4. 반응형 및 접근성 제안
- 기존 프레임의 실제 네비게이션 유지. 모바일에서는 중요한 액션을 스크롤 없이 접근 가능하게 검토하고 데스크톱 스케줄은 정보 밀도를 확보한다.
- 작은 화면에서 표는 기존 패턴에 맞춰 스크롤/상세 전환; 중요한 시간/이름/상태를 숨기지 않는다.
- 키보드 접근, 명확한 focus, 버튼 접근 가능한 이름, 오류와 입력 연결, 터치 조작, 확대 및 언어 확장 검증. 구체적 수치는 원본 확인 후 결정.
- 날짜/시간은 Europe/Paris 표시, UTC 원본 보존. 계약 분/실제 초의 표시 및 반올림 정책 OD-02/04/07/14 미결. 프랑스어 긴 문자열로 overflow 테스트.

## 5. 상태 및 안전한 UI
- Loading/empty/error/offline/permission denied/session expired/stale/confirmation/success는 별도 페이지가 아닌 기존 variant로 우선 표현.
- 출퇴근은 서버 성공 확인 전 완료 표시 금지. 응답 유실은 결과 확인 필요 상태, 동일 idempotency key 재시도 및 상태 조회. 오프라인 출퇴근 큐 없음.
- 권한 없는 메뉴/액션 숨김 또는 제한, 서버 판정 우선. 다른 매장 정보 및 민감 인증 정보 노출 금지.
- 스케줄 Draft는 직원에게 노출하지 않으며 재공개 이전 기존 공개본 유지. 마감 제출/승인 이후 잠금, 반려/재개 이력 보존.
- Push 실패와 Inbox는 구분. ON/OFF만 제공. 실제 기기 수신 아직 미검증.

## 6. Figma 구현 및 검수
원본 frame 링크 → 기존 instance 재사용 → Auto Layout/constraints → 필요 시 variant 확장 → mobile/desktop 및 3언어 검수 → 화면 인벤토리에 node ID/승인 상태 기록. 스타일 변경은 DESIGN_DECISIONS에 근거와 승인일을 남긴다. 기존 추가화면 원본 삭제 금지.


## R1에서 확인한 v0.3 규격 · 2026-12-14

근거는 [공통 컴포넌트](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=2-2), [원본 홈](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=11-7265), [주간 스케줄](https://www.figma.com/design/irFOwvW05Wj41lwSvTl2Y3?node-id=11-8367) 및 기존 v0.3 제작 코드다. 아래 관찰값이 위 초기 추출표의 해당 항목을 갱신한다.

- 본문 #171717, 보조 #525252, 선 #D9D9D9, 선택 배경 #F0F0F0, 바탕 #F6F6F6, 표면 #FFFFFF, 강조 #242424.
- Noto Sans KR Regular / Medium / Bold. 페이지 제목 32 Bold, 섹션 15 Bold, 본문 14 Regular, 설명 13 Regular, 라벨 12 Medium. 모바일 로고 23 Bold, 데스크톱 28 Bold.
- 모바일 390×810, 모서리 14, 본문 좌우 20. 상단 20×12, 하단 탭 12×10, 탭 간격 4. 홈 / 스케줄 / 근무기록 / 내 정보.
- 데스크톱 1240×785, 모서리 12, 사이드바 184, 내부 16×22, 작업 영역 30×26, 세로 간격 18. 패널 내부 여백 16, 간격 12, 반경 12. 주간표 반경 9. 버튼 높이 40, 상태 표시 26.
- Page 1 버튼 2:9 / 2:13 / 2:17, 상태 2:21 / 2:25, 메뉴 2:29 / 2:34, 근무 블록 2:38, 지표 2:43, 입력 2:48, 목록 2:53. 기존 인스턴스의 텍스트 속성을 사용한다.
- 화면 폭은 시안 크기다. CSS 분기점, 다크 모드, 아이콘 체계, 언어별 폴백 및 의미별 색상은 별도 확인이 필요하다.
