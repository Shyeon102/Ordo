# DB-01과 API-00 로컬 통합 검증 · 2026-12-21

루트에서 Node 26과 pnpm 12.26.0으로 실행한다. DB-01의 별도 체크아웃은 필요하지 않다. 원격 D1과 운영 환경 변수는 사용하지 않는다.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm --filter @ordo/database parity
python3 docs/database/tests/test_reference_schema.py
```

루트 `pnpm test`가 먼저 패키지를 빌드한다. [통합 테스트](../../../packages/database/test/api-db.test.mjs)는 빌드된 API·DTO·DB 모듈과 격리된 workerd D1을 사용한다. 단독 실행 시 `pnpm build` 후 `pnpm --filter @ordo/database exec vitest run test/api-db.test.mjs`를 실행한다.

## 확인한 범위

- ELM-02, IAM-07/10, SEC-02, DAT-01. 매번 생성한 합성 초대와 자격 정보로 초대 활성화, Better Auth 사용자명 로그인 및 세션 쿠키 발급, Hono 보호 요청, D1 계정 연결을 확인했다. 인증 없는 요청은 401이다.
- 테스트에서만 등록한 경로가 언어 값을 변경한다. 버전 확인과 단일 행 assertion, 성공 응답 저장은 하나의 D1 배치로 처리한다. 원래 ETag로 재시도 시 최초 응답이 재생되고 버전과 멱등 기록은 한 번만 증가한다. 입력 변경은 409, 새 키와 이전 버전은 412, 퇴사 후 기존 쿠키 재사용은 401이다.
- 기존 DB 테스트에서 신규 설치, 합성 Auth DB 업그레이드, 0행 및 후반 실패 롤백, 동시 출근, 월간 잠금, 게시 변경, 승인 자료 접근을 검증했다.

## 남은 조건

테스트 전용 경로와 어댑터는 제품에 등록하지 않는다. 60초는 테스트 수명에만 사용한다. 실제 브라우저의 쿠키 동작, 운영 권한 정책, 실제 매장 환경 검증은 별도다. [격리 원격 D1 검증 기록](remote-d1-2026-12-16.md)에 원격 테스트 범위와 한계를 남겼다. 운영 이관, 실제 서비스의 게시 비용과 지속 부하 검증은 남아 있다.
