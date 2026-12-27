# DB-01과 API-00 로컬 통합 검증 · 2026-12-16

API-00 `ebb1489`와 DB-01 `bb733d0`을 임시 폴더에 추출한다. DB-01 커밋은 별도 로컬 브랜치 Shyeon102/Ordo에 있다. 두 커밋과 이 문서가 있는 저장소 루트에서 실행한다. Node 26, pnpm 12.26.0, Python 3 및 SQLite가 필요하다. 원격 D1 바인딩과 운영 환경 변수는 사용하지 않는다.

```sh
(
  set -eu
  git cat-file -e ebb1489^{commit}
  git cat-file -e bb733d0^{commit}
  dest=$(mktemp -d /tmp/ordo-db01-check.XXXXXXXX)
  echo "$dest"
  git archive ebb1489 apps/api packages/contracts docs/api docs/product docs/database package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json | tar -x -C "$dest"
  git archive bb733d0 packages/database pnpm-workspace.yaml | tar -x -C "$dest"
  cp docs/database/tests/api-db.local.mjs "$dest/packages/database/test/api-db.test.mjs"
  cd "$dest"
  pnpm install --no-frozen-lockfile
  pnpm install --frozen-lockfile
  pnpm typecheck
  pnpm build
  pnpm --filter @ordo/database parity
  python3 docs/database/tests/test_reference_schema.py
  pnpm test
)
```

DB 쪽 workspace 설정으로 workerd와 esbuild 빌드를 허용한다. 결합 잠금 파일은 임시 폴더에서만 생성되므로 최초 의존성 해석 결과는 실행 시점에 따라 달라질 수 있다. 테스트는 방금 빌드한 API와 DB의 dist를 가져온다. 원래 저장소의 pnpm test만으로는 이 통합 테스트가 실행되지 않는다.

## 확인한 범위

- ELM-02, IAM-07/10, SEC-02, DAT-01. 매번 생성한 합성 초대와 자격 정보로 초대 활성화, Better Auth 사용자명 로그인 및 세션 쿠키 발급, Hono 보호 요청, D1 계정 연결을 확인했다. 인증 없는 요청은 401이다.
- 테스트에서만 등록한 경로가 언어 값을 변경한다. 버전 확인과 단일 행 assertion, 성공 응답 저장은 하나의 D1 배치로 처리한다. 원래 ETag로 재시도 시 최초 응답이 재생되고 버전과 멱등 기록은 한 번만 증가한다. 입력 변경은 409, 새 키와 이전 버전은 412, 퇴사 후 기존 쿠키 재사용은 401이다.
- 기존 DB 테스트에서 신규 설치, 합성 Auth DB 업그레이드, 0행 및 후반 실패 롤백, 동시 출근, 월간 잠금, 게시 변경, 승인 자료 접근을 검증했다.

## 남은 조건

테스트 전용 경로와 어댑터는 제품에 등록하지 않는다. 60초는 테스트 수명에만 사용한다. 실제 브라우저의 쿠키 동작, 운영 권한 정책, 실제 매장 환경 검증은 별도다. DB-01 병합 전에는 [인계서](../implementation-handoff.md)에 따라 승인된 격리 원격 D1에서 마이그레이션·롤백·경합·잠금·게시 규모와 복구를 확인한다. 원격 검증 이후 통합 브랜치에서 이 테스트를 정식 테스트 위치로 옮기고 결합 잠금 파일을 확정한다.
