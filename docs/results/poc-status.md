# Technical PoC status — 2026-12-13 update

Evidence: user-supplied status reports for Network, Authentication and Database; attached excel-export.md. Not independently reproduced in the physical-schema package.

| PoC | Reported results | Decision / remaining gate |
|---|---|---|
| Network | Home Wi-Fi Mac and phone success, mobile network denied. | Basic GO; actual four stores, IPv6/VPN/Private Relay, network ambiguity and API mutation tests. |
| Auth | Deployed Workers + D1: 112 benchmark requests, 0 failures/exceededCpu; hash paths median ~99–152ms, sign-in max 227ms, session median 5ms/p95 24ms/max 46ms. Invitation-only, sealed email routes, atomic redemption, session revocation and CSRF reported working. | Development GO; Free CPU budget not assured, Paid recommended, full auth integration/security tests. Exact source and final test count not supplied. |
| DB | db-poc fc9a461; 19/19 workerd tests, 320 remote IN completed, one OPEN; 480 timed reads; batch rollback, conflicts and snapshot immutability passed. Time Travel restore 3.448s, export/local recovery 5.490s; Free account with seven-day retention reported. Temporary resources deleted. | Development GO; production conditional on full-scale remote CPU/latency/recovery. Zero-row updates not errors; Drizzle 0.45.4 raw parameterized batch incompatibility; native/typed patterns. Indexed reads 1,127,506 → 93,506. |
| Excel | XlsxFlow 1.2.1 selected, 5 integration tests reported; 50/100/500/1000 paced exports valid. 1000 back-to-back 0/20 vs 8/8 paced; 500 back-to-back 20/20. CPU p50 8/9/30/51ms; p95 14/19/49/80ms. | Conditional GO; actual Microsoft Excel, layout, rounding, load and library review pending. Never copy illustrative weekly×4 formula or minutes-only storage into production. |
| Web Push | No new report supplied. | Conditional; device compatibility and delivery/privacy tests pending. |

The Free account was reported in DB PoC; authentication requests above the documented 10ms limit succeeded but Excel observed actual exceededCpu errors. Do not rely on intermittent allowance. Paid recommendation is not a billing action. Local reference schema tests are separate from these PoCs.


## 2026-12-14 확인

별도 PoC 저장소 push-poc@bd90d0f는 VAPID subject 변경 후 Apple 201 수락을 보고한다. [당시 보고서](web-push-reported.md) 이후의 변경이다. 잠금 화면과 알림센터 수신은 현장 검증 대상으로 남는다.
