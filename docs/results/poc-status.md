# Technical PoC status — 2026-12-13 update

Evidence: user-supplied status reports for Network, Authentication and Database; attached excel-export.md. Not independently reproduced in the physical-schema package.

| PoC | Reported results | Decision / remaining gate |
|---|---|---|
| Network | Home Wi-Fi Mac and phone success, mobile network denied. | One store partially checked on 2026-12-22 (see below). Pending four-store comparison, IPv6/VPN/Private Relay, network ambiguity and API mutation tests. |
| Auth | Deployed Workers + D1: 112 benchmark requests, 0 failures/exceededCpu; hash paths median ~99–152ms, sign-in max 227ms, session median 5ms/p95 24ms/max 46ms. Invitation-only, sealed email routes, atomic redemption, session revocation and CSRF reported working. | Development GO; Free CPU budget not assured, Paid recommended, full auth integration/security tests. Exact source and final test count not supplied. |
| DB | db-poc fc9a461; 19/19 workerd tests, 320 remote IN completed, one OPEN; 480 timed reads; batch rollback, conflicts and snapshot immutability passed. Time Travel restore 3.448s, export/local recovery 5.490s; Free account with seven-day retention reported. Temporary resources deleted. | Development GO; production conditional on full-scale remote CPU/latency/recovery. Zero-row updates not errors; Drizzle 0.45.4 raw parameterized batch incompatibility; native/typed patterns. Indexed reads 1,127,506 → 93,506. |
| Excel | XlsxFlow 1.2.1 selected, 5 integration tests reported; 50/100/500/1000 paced exports valid. 1000 back-to-back 0/20 vs 8/8 paced; 500 back-to-back 20/20. CPU p50 8/9/30/51ms; p95 14/19/49/80ms. | Conditional GO; actual Microsoft Excel, layout, rounding, load and library review pending. Never copy illustrative weekly×4 formula or minutes-only storage into production. |
| Web Push | No new report supplied. | Conditional; device compatibility and delivery/privacy tests pending. |

The Free account was reported in DB PoC; authentication requests above the documented 10ms limit succeeded but Excel observed actual exceededCpu errors. Do not rely on intermittent allowance. Paid recommendation is not a billing action. Local reference schema tests are separate from these PoCs.


## 2026-12-14 확인

별도 PoC 저장소 push-poc@bd90d0f는 VAPID subject 변경 후 Apple 201 수락을 보고한다. [당시 보고서](web-push-reported.md) 이후의 변경이다. 잠금 화면과 알림센터 수신은 현장 검증 대상으로 남는다.

## 2026-12-22 매장 Wi-Fi 1차 비교 · ORG-03, ATT-01, OD-05

사용자가 한 매장에서 관찰한 결과다. 재접속 후와 껐다 켠 뒤에도 같은 공인 IP가 보였고 다른 사용자도 같은 IP를 확인했다. 4G에서는 다른 IP가 보였다. 무엇을 껐다 켰는지는 확인되지 않았다. 공유기 재시작이나 회선 재할당 시험으로 집계하지 않는다.

- 이번 관찰 범위에서는 여러 기기가 같은 외부 주소를 사용했고 4G와 구분됐다. 고정 IP, 매장별 고유성, 직원 전용 접속이나 실제 출퇴근 API의 허용·거부는 입증되지 않았다.
- 손님용 Wi-Fi 유무와 주소 공유 여부를 확인한다. 같은 주소라면 IP만으로 직원망과 손님망을 구분할 수 없다. 다른 날 같은 매장에서 다시 비교하고 나머지 세 매장과도 비교한다. 기기별 IPv4/IPv6와 VPN 및 비공개 릴레이 영향은 별도로 확인한다.
- OD-05는 미결이다. 승인된 테스트 환경에서 실제 등록 요청의 서버 검증과 거부 시 정정 요청 경로를 확인한다. 원본 IP, SSID, 개인 식별 정보는 이 기록에 남기지 않는다.
