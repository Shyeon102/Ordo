# API-01 · 인증과 최초 직원 등록

IAM-01/03/04/05/07/10, ORG-01, ELM-01/02/06, CTR-01, SEC-02. apps/api/src/identity.ts의 createIdentityApi는 신뢰하는 서버가 D1, 정확한 origin, 실행 시 주입한 secret, invitationTtlMs를 전달할 때 사용한다. 인증 PoC df7772b와 DB-01의 사용자명 플러그인과 계정 어댑터를 사용한다. 일반 Vite 설정은 인증 정보를 보유하지 않는다.

| 요청 | 처리 |
| --- | --- |
| POST /api/auth/sign-in/username | username, password만 허용한다. 성공하면 Secure HttpOnly 세션 쿠키와 data.ok를 반환한다. |
| POST /api/auth/sign-out | 라이브러리 세션과 쿠키를 폐기한다. |
| GET /api/v1/me | 활성 조직과 사용자, 차단 상태, 소속, 관리 범위와 유효 권한을 다시 읽는다. |
| GET /api/v1/stores | 소속 또는 store.read 범위의 활성 매장만 ID 순으로 반환한다. 기본 50개이며 다음 cursor는 마지막 ID다. |
| POST /api/v1/employees | employee.create와 모든 요청 매장의 관리 범위를 확인한다. Idempotency-Key가 필요하다. |
| POST /api/v1/users/{userId}/invitations | 본문 없이 호출한다. employee.invite와 모든 대상 소속을 확인한다. 관리자 대상은 사업주만 발급한다. |
| POST /api/v1/invitations/redeem | 링크 조각의 token과 직원이 선택한 username, password만 받는다. 활성화 후 별도로 로그인한다. |

직원 등록과 링크 발급은 독립 요청이다. 최초 등록에서만 선택 계약을 저장한다. 계약 생략은 미입력으로 유지한다. 색상이 생략되면 임시 흑백값 #242424를 쓴다. 등록 응답과 감사 기록은 조직 버전 검사를 포함한 동일 배치에서 기록한다. 재시도는 같은 내용과 키로 수행한다. 응답 보존 기한은 기존 제안인 24시간이며 만료 행 정리 작업은 별도다. 링크는 이 응답에 저장하지 않는다.

발급 기간은 OD-11이므로 설정이 없으면 POLICY_UNRESOLVED로 중단한다. 평문은 발급 응답에서만 전달하고 재발급 시 기존 링크를 무효화한다. PoC와 동일하게 활성화 시도는 60초당 8회로 제한한다. 배포 전 신뢰 가능한 에지의 CF-Connecting-IP 처리, 비용과 지속 부하, 본인 확인 절차 및 링크 수명을 검증한다. MFA, 공개 회원가입과 이메일 로그인 경로는 열지 않는다.

루트의 pnpm test가 로컬 workerd에서 실제 마이그레이션과 테스트마다 새로 만든 합성 자격 증명을 사용한다. 원격 D1 및 실제 직원 정보는 사용하지 않는다.

## API-01C · 직원 목록과 브라우저 연결

GET /api/v1/employees는 employee.read가 있는 관리자의 활성 매장과 현재 소속이 겹치는 재직 직원만 반환한다. 다른 소속 매장은 응답에서 제거한다. storeId는 관리 범위 내에서만 허용한다. status는 현재 employmentStatus 기준이며 퇴사자 이력 조회는 별도 권한과 과거 매장 범위를 적용할 후속 작업이다. ID 순으로 기본 50개를 반환한다. 초대 상태는 accountStatus를 사용하며 발급한 링크를 다시 조회할 수 없다.

[로컬 검증](../../apps/web/README.md)은 Miniflare의 임시 D1에 DB-01 마이그레이션과 기존 합성 seed를 적용한다. 로컬 전용 진입점만 합성 owner의 자격 증명을 등록한다. 공개 부트스트랩 API는 없다. 15분은 로컬 검증 값이며 실제 유효기간은 미결이다.
