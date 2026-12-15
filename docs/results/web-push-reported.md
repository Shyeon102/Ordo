# Web Push PoC 결과 — iOS/Android PWA 푸시 (네이티브 앱·유료 서비스 없이)

- PoC: `api-push/`(Hono+Workers+D1) + `web-push/`(React PWA) · 브랜치 `push-poc`
- 배포: **https://ordo-push-poc.ksh30102.workers.dev** (2026-12-13, Worker `ordo-push-poc` + D1 `ordo-push-poc-db`)
- 판정: **CONDITIONAL GO** (아래 근거)

## 1. 결론 요약

| 질문 | 답 | 근거 |
|---|---|---|
| 서버 푸시 발신이 Workers에서 JS만으로 가능한가 | **가능** — `@block65/webcrypto-web-push`(순수 WebCrypto) + 우리 fetch | 무`nodejs_compat` 워커드에서 31/31 통과, aes128gcm 라운드트립 복호화 검증 |
| npm `web-push@4`는? | **부적합** — Node 전용(http_ece/jws/createECDH), `nodejs_compat` 필요 | dist 정적 분석 + 부록 매트릭스 |
| iOS에 Apple 인증서/개발자 유료 계정 필요한가 | **불필요** — 표준 VAPID POST면 APNs(web.push.apple.com)로 전달 | [1][2][3][10] (수신 실증은 수동 체크리스트 대기) |
| 무료 티어로 충분한가 | **조건부** — 요청당 CPU가 10ms를 넘는 경로(로그인 ~33–43ms, 50팬아웃 발송 최대 169ms) 존재 §5 | wrangler tail 실측 |

## 2. 자동 테스트 (workerd + D1, 로컬 — 31/31)

`vitest-pool-workers`로 **실제 workerd 런타임**에서 실행. 테스트 설정에 `nodejs_compat` 없음 —
green 자체가 "런타임 호환성" 요구(요구 1)의 증명이다. 배포본 compat date는 `2026-12-01`,
테스트는 워커드 상한 `2026-08-22` (차이 = 테스트 하한 배리어, 배포 후 별도 실측으로 보완).

- `test/webpush.test.ts` — 발신 암호화/VAPID JWT(ES256 서명 검증)/상태 코드 매핑/4KB 사전 차단
  - 페이로드를 **RFC 8291 수신자 측 독립 구현으로 복호화**해 원본 JSON과 일치 확인 (라이버리 신뢰 없음)
  - workerd는 `crypto.subtle.importKey('HKDF')` 미지원 → 테스트 HKDF는 HMAC 수동 구현
- `test/acceptance.test.ts` — 요구 3~14 + 관례(no-store), 테스트명에 요구 번호 1:1
- 합성 사용자(alice_ko/bob_fr/claire_en)만 사용. 푸시 서비스는 mock fetch.

**주의: 자동 테스트는 "푸시 서비스가 요청을 수락(201)했다"까지 증명한다. 사용자가 실제로 알림을
봤는지는 자동 테스트로 증명할 수 없고, 아래 수동 체크리스트의 몫이다.**

## 3. 배포 환경 검증 (실 URL, 2026-12-13)

`python3 scripts/deployed-smoke.py` + curl — 전부 실제 응답 확인:

- 회원가입(합성)→로그인(HttpOnly 쿠키)→구독 PUT 201→발송→**404 sink**→`expired` 기록→prune 삭제→stats 정합
- 전역 OFF → 발송 `skipped: 1`, 인박스 알림은 그대로 기록 (요구 7/12)
- bob_fr 수신 알림 `lang: "fr"` 렌더 (요구 13, 배포 환경)
- GET `/` SPA 200, 자산 서빙, `sw.js` `text/javascript`, `/api/*` `Cache-Control: no-store`, 미확인 `/api/*` → 404 JSON
- CSRF(타 오리진 상태변경 403), 로그아웃 후 세션 401

벤치마크는 self-sink(`{ORIGIN}/api/push/sink/*`)로 수행 — 외부 푸시 서비스에 부하를 주지 않으면서
암호화·VAPID·fetch·상태해석 전 경로를 실비로 돌린다. (sink는 404를 돌려 expired 경로로 귀결.)

## 4. 팬아웃/저장소 실측

| 항목 | 값 | 방법 |
|---|---|---|
| 구독 1건 등록 CPU | **2ms** (med, n=51, max 4) | `wrangler tail --format json` |
| 로그인(PBKDF2 100k) CPU | **33ms** (med, n=6, max 43) | 동좌 |
| test/send 팬아웃 1구독 | 4ms | 동좌 |
| **test/send 팬아웃 50구독** | **CPU max 169ms, wall max ~8.4s** (n=6 중 최대 발송) | 동좌 + 타이밍 |
| exceededCpu / exception | **0 / 0** (189호출 전체) | 동좌 |
| D1 크기 (시드+정리 후) | **90.1 kB** | `wrangler d1 info` |
| D1 쓰기 (구독50+발송50+정리 전체 세션) | write 182건 / rows_written 595 | `d1 info` 24h |

- 구독 행 ≈0.6 kB, 발송 이력·알림 포함 50팬아웃 1회 ≈30 kB → **무료 한도(5GB) 대비 우려 없음**.
- cron `*/5` + 재시도 배치 50건은 무료 D1 읽기 한도 내(단, 발송량이 커지면 구독 인덱스·배치 크기 재조정).
- 50연속 구독 등록 wall 20.5s는 클라이언트 직렬 TLS RTT 때문(서버 CPU 2ms) — 실제 디바이스에선 1회성.

## 5. 무료 티어 적합성 (핵심 배리어)

Free 계획은 요청당 **CPU 10ms**. 실측:

- 일반 요청(조회/구독/발송 1건): 1~5ms ✅
- **로그인: 33~43ms** ❌ (PBKDF2-SHA256 100k — 보안 파라미터를 낮추지 않고 그대로 둠. 낮추는 건 금지 사항)
- **50구독 동시 발송: 최대 169ms** ❌ (단발 요청에 50건 직렬 발송을 모두 수행)
- 단, 189호출 전부 `outcome: ok` / exceededCpu 0 → **이 계정은 무료 계획이 아니거나 enforcement 유예
  가능성이 큼** (문서상 10ms는 유연하게 적용됨). 계정 계획은 대시보드에서 확인 필요 — 관측만으로
  무료 적합을 인증하지 않는다.

**권고 (본 PoC 범위 외 후속)**: ① 발송을 단발 요청 대신 D1 저장 + cron/Durable Objects 배치로 이동
(재시도 경로는 이미 cron이라 유사 패턴으로 확장 가능) ② KDF 부하가 큰 인증은 이 PoC의 하네스가 아니라
auth-poc 결론(CONDITIONAL GO)을 참조 ③ 무료 계획 확정 시 PBKDF2 iterations를 계획에 맞게 재평가하되
그때도 "보안 약화 = 배리어"로 보고한다.

## 6. 브라우저/OS 호환 매트릭스

출처: `notes/research-matrix.json` (18건 인용 — webkit.org 13439/13878/15063, web.dev push FAQ/TTL,
Apple Web Push docs, signops, w3.org Push API, MDN, WebKit bugs 263687/268797/259212 등).

| 역량 | iPhone PWA | Android PWA | Desktop Chrome | Desktop Safari |
|---|---|---|---|---|
| 최소 환경 | **iOS 16.4+**, 홈 화면 설치 앱만 (Safari 탭 ✕) [1] | 설치 불필요, Chrome 탭/설치 모두 [8] | 설치 불필요, 브라우저 실행 중 [6] | Safari 16 / macOS 13+ [3] |
| 권한 요청 | 설치 앱 내 탭 제스처, await 선행 금지 [1][2] | user activation [8] | transient activation [6] | 명시 제스처 [4] |
| 발신 인증 | **표준 VAPID, Apple 인증서 불필요** [2][3]; `sub` 허위 mailto → 403 BadJwtToken [10] | VAPID | VAPID | VAPID [3] |
| 엔드포인트 | web.push.apple.com [1][10] | fcm.googleapis.com [8] | fcm.googleapis.com [8] | *.push.apple.com (webpushd) [3] |
| 앱 종료 시 전달 | **O** (APNs — 잠금화면/알림센터) [1][3] | **O** (FCM이 SW 깨움) [6] | ✕ (완전 종료 시) | O (webpushd) |
| 저전력/절전 | **미확인 — 기기 테스트 항목** | 배터리 세이버가 지연 가능 | n/a | n/a |
| 구독 수명 | 문서화된 TTL 없음. 아이콘 삭제/권한 회수 시 죽음 [10][11] | FCM 엔드포인트 회전, `pushsubscriptionchange` 필수 [11] | 동일 | 수명 불명 [4] |
| 회수 시 상태 | 410/404 [10][11] | 404/410 | 404/410 | RFC 8030 [11] |
| TTL 준수 | 미확인 | FCM TTL 준수, 만료는 조용히 드롭(410 아님) [9] | 동일 | 미확인 |
| 포커스 중 배너 | iOS 18.x 표시됨, click 불신뢰 보고 [12][16] | O | O | O |

SW 규범 사실: at-least-once 재전달(idempotent 필수) [13] · `tag`로 교체 [14] · `notificationclick`은
SW 전역에서만 [15] · iOS 딥링크는 `clients.openWindow`가 start_url로 열리던 역사적 문제 [16-18].
본 구현은 dedupe(`ordo-seen:` 3일), `tag=notification.id`, SW 내 클릭 핸들러, `pushsubscriptionchange`
재구독으로 대응.

## 7. 보안/프라이버시 한계 (보고)

- **VAPID `sub`**: 현재 `mailto:ordo-push-poc@ordo.invalid`. Apple은 허위로 보이면 403 BadJwtToken —
  실서비스 전환 시 실제 연락처 필요 [10].
- 푸시 페이로드는 **E2E가 아니다**: 브라우저/OS 복호화 전까지 push 서비스(FCM/APNs) 경유.
  본문에 민감 정보 금지 — 현재 payload는 `{id,title,body,url}`뿐이며 서버가 내용을 통제.
- 구독 endpoint는 **비밀** (알고 있으면 그 구독에 발송 가능) — HttpOnly 세션 하의 API로만 노출,
  로그아웃 시 세션 폐기, endpoint 재등록 시 소유자 재할선(요구 14).
- 인증 하네스(PBKDF2 100k/해시 세션)는 **PoC 수준 합성 사용자용**. 실제 사용자 도입은 auth-poc
  평가( scrypt/CPU )로 재평가해야 함.
- iOS: 푸시 내용은 잠금화면에 평문 노출 — OS 표준 한계. 알림 contenthide/마스킹은 PWA 수준에서는 불가.
- 이 PoC는 무료 D1 단일 리전(APAC)이며 서브스크립션 감사 로그를 보관하지 않는다(개인정보 최소화 방향).

## 8. 수동 디바이스 체크리스트 (배포 URL 기준, 자동 아님)

준비: `alice_ko` 등 합성 계정으로 로그인 → "알림 허용" 버튼은 **탭 핸들러 안에서만** 동작.

### iPhone (iOS 16.4+, Safari)
- [ ] Safari에서 사이트 열기 → 공유 → "홈 화면에 추가"로 설치 (탭에서는 푸시 권한 자체가 안 나옴)
- [ ] 설치 앱 실행 → 로그인 → 알림 허용 탭 → 권한 배너 노출
- [ ] 서버 테스트 발송 → 잠금화면/알림센터 수신 (Safari/앱 종료 상태)
- [ ] 알림 탭 → 앱 열림 + `/inbox` 해당 알림으로 딥링크 (`?n=<id>`)
- [ ] 같은 알림 재수신 시 중복 배너 없음(dedupe) 확인
- [ ] 설정 OFF → 발송 스킵(인박스만), ON → 재개
- [ ] 홈 화면에서 앱 삭제 후 재설치 → 재구독 동작 (구 410 경로는 서버 prune 로그로 확인)
- [ ] 저전력 모드에서 수신 지연/누락 여부 (문서 없음 — 이 PoC가 직접 관측)
- [ ] (선택) 기기를 며칠 켠 뒤 기존 endpoint로 발송 → 410 회전 경로 관측

### Android (Chrome)
- [ ] 크롬 탭에서 설치 불필요 로그인 → 알림 허용 → 종료 상태 발송 → 수신 (FCM 깨움)
- [ ] 설치(PWA) 후 동일 테스트
- [ ] 알림 탭 → 해당 알림으로 이동 / 같은 tag 교체 동작
- [ ] 사이트 데이터 초기화 후 발송 → 404/410 → 서버가 구독 만료 처리 확인 (`GET /api/push/subscriptions`)

### 공통
- [ ] 푸시 본문에 민감 정보가 뜨지 않는지(테스트 문구만) 확인
- [ ] 다른 계정 로그인 후 이전 계정 알림이 수신되지 않는지 (요구 14)

## 9. GO 여부

**CONDITIONAL GO.**

- **GO 근거**: 표준 Web Push만으로 서버 전 경로(발신 서명·암호화·전송·수명주기·재시도·i18n·ON/OFF)가
  Workers 무료 스택에서 코드 80.7 KiB로 동작. iOS에 Apple 인증서/유료 서비스 불필요(서버 측 기준).
  자동 31/31 + 배포 URL 수명주기 실측 통과.
- **조건**:
  1. §8 스마트폰 수동 수신 확인 (특히 iOS 홈 화면 설치 경로, 저전력 모드) — 미확인 시 배포 금지.
  2. CPU 예산: 로그인·대규모 팬아웃이 10ms를 초과 — 유료 계획 확인/전환 또는 발송 비동기화(§5) 전제로만
     무료 계획 운영. 계정 계획 확인 필요(관측상 무료 enforcement 미작동).
  3. VAPID `sub` 실제 연락처 교체 후 재검증.
- **NO-GO가 아닌 이유**: 실패한 요구 없음. 남은 것은 확인 항목(수동 수신, 계획 확인)이지 기술적 장벽이 아님.

## 부록: 재현

```bash
pnpm --filter @ordo-poc/api-push exec vitest run      # 31 tests (로컬 workerd)
python3 api-push/scripts/deployed-smoke.py            # 배포 URL 수명주기 + 팬아웃 벤치
cd api-push && pnpm exec wrangler tail ordo-push-poc --format json   # CPU 실측
```
