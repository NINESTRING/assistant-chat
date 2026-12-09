# assistant-chat 웹

개인 비서의 웹 앱(Next.js 16). 지출·운동·일기·일정을 보기 전용 페이지로 보여 주고, 오른쪽 패널에서 비서와 대화한다. 데이터는 모두 `apps/api`에서 받고 DB에는 붙지 않는다. 로그인은 Authentik(OIDC, 공개 클라이언트 + PKCE)이고, 토큰은 암호화한 `HttpOnly` 쿠키(`ac_session`)에만 들어 있어 브라우저 자바스크립트에 닿지 않는다. 브라우저의 호출은 모두 같은 출처의 `/api/*`로 가고, 서버가 토큰을 붙여 `apps/api`로 넘긴다.

## 준비

1. `apps/api`를 먼저 띄울 수 있게 한다(`apps/api/README.md`의 로컬 실행 순서).
2. Authentik의 `assistant-chat` 제공자(API와 같은 애플리케이션, 공개 클라이언트)의 리다이렉트 주소에 `http://localhost:3001/auth/callback`을 더한다. API의 `http://localhost:8787/callback`은 그대로 둔다. 스코프 `openid`, `offline_access`가 허용돼 있어야 리프레시 토큰이 나온다.
3. `apps/web/.env.example`을 `apps/web/.env.local`로 복사하고 빈 값을 채운다. `OIDC_ISSUER`는 API의 `OIDC_ISSUER`, `OIDC_CLIENT_ID`는 API의 `OIDC_AUDIENCE`와 같은 값이다. `SESSION_SECRET`은 `openssl rand -base64 32`로 만든다. `.env.local`은 커밋하지 않고 값을 출력하지 않는다.

## 실행 순서

1. DB(Docker `assistant-chat-db`)를 띄운다.
2. `pnpm --filter api start:dev` (포트 3000).
3. `pnpm --filter web dev` (포트 3001). 브라우저에서 `http://localhost:3001`을 열면 로그인 화면이 나온다.

프로덕션 빌드로 보려면 `pnpm --filter web build` 뒤 `pnpm --filter web start`(포트 3001).

## 스크립트

| 명령 | 하는 일 |
| --- | --- |
| `pnpm --filter web dev` | 개발 서버(포트 3001) |
| `pnpm --filter web build` | 프로덕션 빌드(타입 검사 포함) |
| `pnpm --filter web start` | 빌드 결과로 서버(포트 3001) |
| `pnpm --filter web typecheck` | `tsc --noEmit`(앱, 단위 테스트, e2e 파일 모두) |
| `pnpm --filter web lint` | ESLint |
| `pnpm --filter web test` | 단위·컴포넌트 테스트(Vitest, `src/**/*.test.{ts,tsx}`). 서버를 띄우지 않는다 |
| `pnpm --filter web test:e2e` | 브라우저 스모크 테스트(Playwright, `e2e/`). 아래 참고 |

## 환경변수

`src/lib/env-core.ts`의 `envSchema`가 처음 읽을 때 검사한다. 틀리면 변수 이름만 담은 오류로 멈춘다(값은 오류 문구에 넣지 않는다). 모두 서버에서만 읽고, 브라우저로 나가는 `NEXT_PUBLIC_` 변수는 없다.

| 이름 | 필수 / 기본값 | 뜻 |
| --- | --- | --- |
| `API_URL` | `http://localhost:3000` | `apps/api` 주소 |
| `APP_URL` | `http://localhost:3001` | 이 앱의 공개 주소. 로그인 리다이렉트 주소와 `/api/*` 쓰기 요청의 Origin 검사 기준. `https`면 쿠키에 `Secure`가 붙는다 |
| `OIDC_ISSUER` | 필수 | OIDC 발급자 주소. API의 `OIDC_ISSUER`와 같은 값(https) |
| `OIDC_CLIENT_ID` | 필수 | OIDC 클라이언트 ID. API의 `OIDC_AUDIENCE`와 같은 값 |
| `SESSION_SECRET` | 필수, 32자 이상 | 세션 쿠키 암호화 키. 바꾸면 모든 세션이 끝난다 |

## 브라우저 스모크 테스트 (`test:e2e`)

스택 전체를 로컬에서 띄우고 Chromium으로 눌러 본다. 실제 Authentik과 운영 DB·API에는 닿지 않는다.

준비(한 번):

- Docker의 테스트 DB `postgres://postgres:assistant@localhost:5432/assistant_test`에 테이블이 있어야 한다(`apps/api`의 e2e가 만든다: `apps/api/README.md`의 테스트 절).
- Chromium: `pnpm --filter web exec playwright install chromium`.
- `openssl`(테스트 발급자의 자체 서명 인증서를 만든다).

실행: `pnpm --filter web test:e2e`. `e2e/global-setup.ts`가 다음을 한다.

1. DB 주소가 `assistant_test`인지 `assertTestDatabase`로 확인한다. 다른 DB면 아무것도 하지 않고 멈춘다.
2. 포트 3100(API)과 3101(웹)이 비어 있는지 본다. 개발 서버(3000, 3001)와 겹치지 않는다. 누가 쓰고 있으면 그 포트를 알려 주고 멈춘다.
3. `apps/api`(`nest build`)와 `apps/web`(`next build`)을 지금 코드로 빌드한다. 웹은 `next dev`가 아니라 프로덕션 빌드로 확인한다. `apps/web/.next`를 덮어쓰므로 그 빌드로 띄운 `next start`가 있으면 먼저 내린다.
4. 가짜 주인 `e2e-web-user`의 행을 지우고(지난 실행이 남긴 것) 시드를 넣는다: 이번 달·지난달 거래, 이번 달 운동, 일기, 열흘 뒤 일정. 테이블을 비우지 않는다.
5. 테스트 발급자(`apps/api/test/support/issuer.ts`)를 https로 띄운다. JWKS, discovery 문서, 리프레시 토큰만 받는 토큰 엔드포인트가 있다(로그인 화면은 없다).
6. API를 `AI_MODEL=fake`, `NODE_ENV=development`로 저장소 루트에서 띄운다(그래서 `apps/api/.env`를 읽지 않는다). 웹은 `next start`로 띄운다. 환경변수는 명령의 환경으로만 넘기고 `.env` 파일을 쓰지 않는다.
7. 브라우저에는 로그인 화면을 거치지 않고, 테스트 키로 서명한 6시간짜리 토큰을 `sealSession`으로 봉한 `ac_session` 쿠키를 넣는다.

끝나면(실패, Ctrl-C 포함) 띄운 프로세스를 모두 내리고 `e2e-web-user`의 행과 대화만 지운다. 서비스 로그는 `apps/web/test-results/stack-logs/`에, 실패한 테스트의 trace는 `apps/web/test-results/`에 남는다.

주의:

- **`apps/api`의 e2e(`pnpm --filter api test:e2e`)와 동시에 돌리지 않는다.** 같은 `assistant_test` DB를 쓰고, API의 e2e는 테이블을 비운다.
- 테스트는 한 워커에서 차례로 돈다(한 테스트가 API를 내렸다 올린다). 재시도는 0회다.
- 브라우저 콘솔에 오류가 찍히거나 잡히지 않은 페이지 오류(하이드레이션 불일치 포함)가 나면 그 테스트는 실패한다.

시나리오: 쿠키가 없으면 로그인 화면, 홈 카드 4개와 시드 금액, 지출 페이지의 달 이동, 빈 달의 `기록이 없습니다`, 일정 질문의 스트리밍 답과 조회 문구, 사이드바에 생긴 대화 다시 열기, 대화 삭제, API를 내렸을 때의 오류 문구와 `다시 시도`, API가 토큰을 거부할 때 `/api/*`의 401, `document.cookie`에 `ac_session`이 없음, 폭 375px에서 가로 스크롤 없음, 만료가 가까운 세션의 갱신(페이지와 `/api/*`), 답변이 끝난 뒤 새로고침 없이 페이지 데이터 갱신, 답변 중 패널을 닫아도 끝까지 받음, Enter와 Shift+Enter, 지출·운동 차트의 막대.

자동화하지 않은 것: 실제 Authentik 로그인과 로그아웃, 한글 조합(IME) 중의 Enter(자동화로 조합 상태를 만들 수 없다), 실제 모델의 쓰기 Tool 뒤의 페이지 갱신, `중단` 버튼.

## 알려진 한계

- 토큰 갱신의 단일 실행(같은 리프레시 토큰으로 동시에 들어온 요청을 한 번만 갱신)은 프로세스 메모리에 있다. 인스턴스 하나를 기준으로 한다. 여러 개를 띄우면 인스턴스마다 따로 갱신한다.
- 세션은 30일 동안 한 번도 쓰지 않으면 끝나고 다시 로그인해야 한다(쓸 때마다 30일로 늘어난다).
- 답변 도중에 탭을 닫거나 새로고침하면 그 턴은 끊긴다(패널을 닫는 것은 괜찮다).
- 폰 화면의 대화 대화상자는 초점 가두기(focus trap)와 뒤쪽 스크롤 잠금이 없다.
- 실제 Authentik 로그인은 자동화로 확인하지 않았다(사람이 확인한다).
- 배포(Docker, gitops)는 범위 밖이다.
