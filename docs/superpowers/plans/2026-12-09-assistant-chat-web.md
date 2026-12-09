# assistant-chat 웹 (`apps/web`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 로그인하면 지출·일기·운동·일정 현황이 보이고 어느 페이지에서든 비서와 대화할 수 있는 Next.js 웹 앱을 `apps/web`에 만든다.

**Architecture:** 브라우저는 Next.js하고만 통신한다(설계 4절 방식 1). Next.js 서버가 Authentik 로그인을 처리하고, 토큰을 암호화한 `HttpOnly` 쿠키에 두고, `apps/api`를 Bearer 토큰으로 대신 호출한다. 페이지는 서버 컴포넌트가 데이터를 받아 그리고, 대화만 클라이언트 컴포넌트(`useChat`)다.

**Tech Stack:** Next.js 16 (App Router, `proxy.ts`), React 19, Tailwind CSS 4, shadcn CLI 4 (sidebar, card, table, chart 등), `@ai-sdk/react` 4 + `ai` 7, `openid-client` 6, `iron-session` 9, Zod 4, Vitest 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-assistant-chat-design.md` (7절이 이 계획의 범위, 8·9절이 검증과 사용자 작업)

**이 계획이 정한 것(설계의 [빌더] 항목, 틀리면 말해 주세요):**

- 세션: `iron-session`(암호화 쿠키) + `openid-client`(인가 코드 + PKCE, 갱신). Auth.js 계열은 세션 저장 방식과 갱신을 직접 다루기 어려워 쓰지 않는다.
- Authentik 애플리케이션은 API 계획의 `assistant-chat`(공개 클라이언트)을 같이 쓴다. 리다이렉트 주소만 추가한다. 그래야 토큰의 `aud`가 API 설정과 같다.
- 토큰 갱신은 `proxy.ts`에서 한다. Next.js는 서버 컴포넌트 렌더 중 쿠키 쓰기를 지원하지 않는다(문서 확인).
- 대화 창은 오른쪽에 붙는 패널이다(페이지를 덮지 않는다). 폰에서는 전체 화면 시트.
- 필터(달, 기간, 검색어)는 URL 쿼리로 둔다. 서버가 그대로 그린다.
- 포트: API 3000, 웹 3001.

## Global Constraints

- 액세스·리프레시 토큰은 브라우저 자바스크립트에 닿지 않는다: 쿠키는 `HttpOnly`, `SameSite=Lax`, 운영에서 `Secure`. 토큰을 props, 직렬화되는 값, 로그, 오류 문구에 넣지 않는다. `NEXT_PUBLIC_` 환경변수를 만들지 않는다.
- `apps/web`은 DB에 붙지 않는다. 데이터는 전부 `apps/api`에서 받는다. `apps/api`의 응답을 캐시하지 않는다(`cache: 'no-store'`).
- 페이지는 보기 전용이다. 추가·수정·삭제 UI를 만들지 않는다(대화 삭제와 로그아웃만 예외).
- 숫자는 API가 준 값만 보인다. 웹에서 합계·평균을 다시 계산하지 않는다(증감률 같은 표시용 비율도 API의 `difference`, `baseTotal`만으로 만든다).
- "이번 달"과 날짜 기본값은 웹이 Asia/Seoul로 계산해 API에 넘긴다. 일정 시각은 한국 시간으로 보인다. 날짜만 있는 값(`2026-11-03`)은 `Date`로 바꾸지 않고 문자열 그대로 다룬다.
- 금액은 원 단위 정수에 천 단위 구분(`12,300원`), 환불은 음수 그대로(`-4,500원`).
- 화면 문구는 한국어. 데이터가 없으면 `기록이 없습니다`. API에 닿지 않으면 페이지가 깨지지 않고 오류 문구와 `다시 시도`를 보인다.
- 브라우저에서 시작하는 호출은 같은 출처의 `/api/*` 경로만 쓴다. `GET`이 아닌 경로는 `Origin` 헤더가 `APP_URL`과 같은지 확인하고 다르면 403.
- `useChat`은 새 메시지의 텍스트만 보낸다(`{ text }`). 지난 메시지는 `GET /conversations/:id`로 받는다.
- 운영(`thatsmycodename.com`의 DB·API)에 붙지 않는다. Authentik 로그인만 실제 것을 쓴다. `.env`, `.env.local`의 값을 출력하지 않는다. `assistant-mcp`에서는 아무것도 실행하지 않는다.
- API를 쓰기 전에 설치된 버전의 문서를 읽는다: `node_modules/next/dist/docs/`(없으면 context7 `/vercel/next.js` 버전 16), AI SDK(context7 `/websites/ai-sdk_dev_ai-sdk-ui`), shadcn(`/websites/ui_shadcn`), `iron-session`·`openid-client`의 README.
- 기본값과 다른 설정에는 이유 주석. 커밋은 Conventional Commits, 설명과 본문은 한국어. `apps/api`의 Tool, 지시문, 스키마, 마이그레이션은 건드리지 않는다(Task 1의 인증 오류 변환만 예외).
- 각 Task는 `pnpm --filter web typecheck`, `lint`, `test`가 통과하고 검사한 파일 수가 0이 아닌 것을 확인한 뒤 끝난다.

## Review Focus

1. **토큰 갱신이 겹친다**: 페이지 하나가 요청 여러 개를 동시에 보내는데 액세스 토큰이 막 만료됐다. Authentik이 리프레시 토큰을 한 번만 쓰게 하면 두 번째 갱신이 실패해 로그아웃된다 → 같은 리프레시 토큰의 갱신은 한 번만 나가야 한다(Task 3).
2. **쿠키가 4096바이트를 넘는다**: 액세스 토큰(JWT)과 리프레시 토큰을 한 쿠키에 봉하면 브라우저가 조용히 버려 로그인이 반복된다 → 실제 크기의 토큰으로 봉한 길이를 테스트하고, 넘으면 나눠 담는다(Task 3).
3. **한국 시간 자정·월말**: UTC 15:00 전후와 12월 31일에 "이번 달", 전월, 달의 첫날·끝날이 틀린다(Task 4).
4. **대화 중 끊김**: 브라우저가 중단하거나 탭을 닫았는데 API 호출이 계속된다(요금), 또는 쓰기가 실행된 뒤 끊겼는데 페이지가 옛 값으로 남는다(Task 5, 9).
5. **API가 죽었거나 401을 준다**: 페이지가 500 화면으로 깨지거나, 401에서 로그인으로 가지 않고 빈 화면이 된다(Task 4, 6).

---

### Task 0: 사용자 준비 (사람이 한다)

- [ ] Authentik `assistant-chat` 제공자의 리다이렉트 주소에 `http://localhost:3001/auth/callback` 추가(API 계획의 `http://localhost:8787/callback`은 그대로). 스코프 `openid offline_access`가 허용돼 리프레시 토큰이 나오는지 확인.
- [ ] `apps/api/.env`가 준비돼 있다(API 계획 Task 0).
- [ ] `apps/web/.env.local`을 `.env.example`에서 만든다(Task 2가 예시를 만든 뒤). `SESSION_SECRET`은 `openssl rand -base64 48`로 만든다.

Task 1~9는 이 준비 없이 진행된다. Task 10의 실제 로그인 확인만 기다린다.

### Task 1: API — 서명 키를 받지 못할 때 503

**Files:**
- Modify: `apps/api/src/auth/oidc-auth.provider.ts` (또는 인증 오류를 잡는 가장 좁은 자리)
- Test: `apps/api/test/auth.e2e-spec.ts`
- Modify: `apps/api/README.md` ("알려진 한계"에서 이 항목 삭제)

**Interfaces:**
- Produces: 유효한 형식의 JWT를 받았는데 JWKS를 한 번도 받지 못한 상태면 `503 {"statusCode":503,"message":"Service Unavailable"}`. 그 밖의 인증 실패는 지금처럼 401.

- [ ] **Step 1: 실패하는 테스트** — `'서명 키 주소에 닿지 못하면 503'`: 발급자 서버를 닫은 뒤(키를 받기 전) 유효한 토큰으로 `GET /me` → `503`. `'키를 받은 뒤 발급자가 죽어도 200'`은 기존 동작 고정.
- [ ] **Step 2:** `TEST_DATABASE_URL=… pnpm --filter api test:e2e -- auth` → 첫 테스트가 500으로 실패.
- [ ] **Step 3: 구현** — `@nestjs/authentication` 0.1.8의 소스에서 JWKS 조회 실패가 어떤 오류로 올라오는지 읽고, 그 오류만 `ServiceUnavailableException`으로 바꾼다. 서명 불일치·만료를 503으로 바꾸지 않는다. 로그는 `describeError`만.
- [ ] **Step 4:** api의 typecheck, test, test:e2e 전부 통과.
- [ ] **Step 5: Commit** `fix(api): 서명 키를 받지 못하면 500 대신 503으로 답한다`

### Task 2: 웹 뼈대

**Files:**
- Create: `apps/web/` — `package.json`(name `web`), `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `components.json`, `vitest.config.ts`, `.env.example`, `.gitignore`
- Create: `apps/web/src/app/{layout.tsx,globals.css,page.tsx}`, `apps/web/src/lib/{env.ts,env.test.ts,utils.ts}`
- Modify: `AGENTS.md`(Layout 절에 `apps/web` 추가, Review 3번에 웹 경로 언급), 루트 `pnpm-workspace.yaml`(필요한 `allowBuilds`만)

**Interfaces:**
- Produces: 스크립트 `dev`(`next dev -p 3001`), `build`, `start`(`-p 3001`), `typecheck`(`tsc --noEmit`), `lint`(`eslint .`), `test`(`vitest run`).
- Produces: `env`(`src/lib/env.ts`, 서버 전용 — 파일 맨 위 `import 'server-only'`):

```ts
export const envSchema = z.object({
  API_URL: z.url().default('http://localhost:3000'),      // apps/api 주소
  APP_URL: z.url().default('http://localhost:3001'),      // 이 앱의 공개 주소: 리다이렉트 주소와 Origin 검사의 기준
  OIDC_ISSUER: z.url(),                                    // apps/api의 OIDC_ISSUER와 같은 값
  OIDC_CLIENT_ID: z.string().min(1),                       // apps/api의 OIDC_AUDIENCE와 같은 값
  SESSION_SECRET: z.string().min(32),                      // 쿠키 암호화 키
});
export function loadEnv(source: Record<string, string | undefined>): Env; // 실패하면 변수 이름만 담은 오류(값은 넣지 않는다)
export const env: Env; // loadEnv(process.env), 처음 읽을 때 한 번
```

- [ ] **Step 1:** `pnpm dlx create-next-app@16`의 현재 옵션을 문서로 확인하고 `apps/web`에 App Router, TypeScript, Tailwind, ESLint, `src/` 구조로 만든다. 생성된 git 저장소·락파일은 지우고 워크스페이스에 맞춘다. `packageManager`, `engines`는 루트를 따른다.
- [ ] **Step 2:** shadcn을 문서의 모노레포/Next.js 절차대로 초기화하고(기본 테마, CSS 변수) `button card input table badge skeleton separator sidebar sheet scroll-area select tooltip chart`를 추가한다.
- [ ] **Step 3: 실패하는 테스트** `env.test.ts` — `'필수 값이 없으면 변수 이름을 말한다'`(오류 문구에 `SESSION_SECRET` 포함, 값은 미포함), `'31자 SESSION_SECRET은 거부'`, `'기본 주소'`(`API_URL` 3000, `APP_URL` 3001).
- [ ] **Step 4:** `env.ts` 구현 → 통과.
- [ ] **Step 5:** `page.tsx`는 임시로 `assistant-chat` 제목만. `pnpm --filter web build`가 통과하고, `dev`로 띄워 `curl -s localhost:3001`이 200인지 확인.
- [ ] **Step 6:** `.env.example`에 다섯 변수와 한국어 설명(값은 로컬 기본값 또는 빈칸). `.env*`는 git에서 제외하고 `.env.example`만 포함.
- [ ] **Step 7: Commit** `feat(web): Next.js와 shadcn 뼈대 추가`

### Task 3: 로그인과 세션

**Files:**
- Create: `apps/web/src/lib/session.ts`, `session.test.ts`, `oidc.ts`, `refresh.ts`, `refresh.test.ts`
- Create: `apps/web/src/app/auth/{login,callback,logout}/route.ts`, `apps/web/src/app/login/page.tsx`
- Create: `apps/web/src/proxy.ts`, `proxy.test.ts`

**Interfaces:**
- Produces (`session.ts`, 서버 전용):

```ts
export interface Session { accessToken: string; refreshToken: string; expiresAt: number } // expiresAt: 유닉스 초(UTC)
export const SESSION_COOKIE = 'ac_session';
export async function sealSession(session: Session): Promise<string>;
export async function unsealSession(value: string | undefined): Promise<Session | null>; // 깨졌거나 없으면 null
export const sessionCookieOptions: { httpOnly: true; sameSite: 'lax'; secure: boolean; path: '/'; maxAge: number }; // maxAge 30일
export async function getSession(): Promise<Session | null>;      // next/headers cookies()에서 읽기만
export async function requireAccessToken(): Promise<string>;      // 없으면 redirect('/login')
```

- Produces (`refresh.ts`): `refreshSession(session: Session, refresher: (refreshToken: string) => Promise<Session>): Promise<Session | null>` — 같은 `refreshToken`에 대한 동시 호출은 `refresher`를 한 번만 부르고 결과를 30초간 재사용한다. 실패하면 `null`.
- Produces (경로): `GET /auth/login`(state·PKCE를 10분짜리 암호화 쿠키 `ac_login`에 두고 Authentik으로 302, 스코프 `openid offline_access`), `GET /auth/callback`(코드 교환 → `ac_session` 설정 → `/`로 302; state 불일치·오류는 `/login?error=1`), `POST /auth/logout`(Origin 검사, 리프레시 토큰 폐기 시도, 쿠키 삭제, `/login`으로 303), `/login` 페이지(`로그인` 버튼 하나, `error`가 있으면 `로그인하지 못했습니다. 다시 시도해 주세요.`).
- Produces (`proxy.ts`): `/login`, `/auth/*`, `/_next/*`, 정적 파일을 뺀 모든 경로에서 — 세션이 없으면 페이지는 `/login`으로 302, `/api/*`는 `401 {"error":"unauthorized"}`. `expiresAt`까지 60초 이하면 `refreshSession`으로 갱신해 **응답 쿠키와 이 요청이 뒤로 넘기는 Cookie 헤더 둘 다** 새 값으로 바꾼다. 갱신 실패는 세션 없음과 같다(쿠키 삭제).

- [ ] **Step 1: 실패하는 테스트** `session.test.ts` — `'봉한 세션을 다시 연다'`, `'다른 키로 봉한 값은 null'`, `'손상된 값은 null'`, `'1,600자 액세스 토큰과 200자 리프레시 토큰을 봉한 쿠키가 4,096바이트 미만'`(넘으면 Step 3에서 쿠키를 둘로 나누고 이 테스트를 "각 조각이 4,096 미만"으로 바꾼다).
- [ ] **Step 2: 실패하는 테스트** `refresh.test.ts` — `'동시 10건이 갱신을 한 번만 부른다'`, `'갱신 실패는 null이고 다음 호출은 다시 시도한다'`, `'다른 리프레시 토큰은 따로 갱신한다'`, `'30초 안의 같은 토큰은 저장된 결과를 받는다'`(가짜 시계).
- [ ] **Step 3:** `session.ts`, `refresh.ts` 구현 → 통과.
- [ ] **Step 4:** `oidc.ts` — `openid-client` 6 README의 discovery, PKCE, `authorizationCodeGrant`, `refreshTokenGrant`를 읽고 감싼다. 공개 클라이언트(시크릿 없음). 리다이렉트 주소는 `${APP_URL}/auth/callback`. discovery 결과는 프로세스에 한 번 캐시.
- [ ] **Step 5: 실패하는 테스트** `proxy.test.ts`(`NextRequest`로 `proxy()`를 직접 호출, `refresher`는 주입) — `'세션 없는 페이지 요청은 /login으로'`, `'세션 없는 /api 요청은 401 JSON'`, `'만료 59초 전이면 갱신하고 응답과 넘기는 요청 양쪽에 새 쿠키'`, `'61초 남았으면 건드리지 않는다'`, `'갱신 실패면 쿠키를 지우고 /login으로'`, `'/login과 /auth/callback은 세션 없이 통과'`.
- [ ] **Step 6:** `proxy.ts`와 세 경로, `/login` 페이지 구현. Next.js 16의 `proxy` 문서에서 런타임(Node인지)과 요청 헤더를 바꿔 넘기는 방법을 확인한다. 프로세스 메모리의 단일 실행 맵이 proxy 런타임에서 요청 사이에 유지되지 않으면 멈추고 보고한다.
- [ ] **Step 7:** 통과 확인. 로그·오류 문구에 토큰이 없는지 `grep`으로 확인(`console.` 호출 전수).
- [ ] **Step 8: Commit** `feat(web): Authentik 로그인과 암호화 쿠키 세션 추가`

### Task 4: API 클라이언트, 타입, 시간·금액 표시

**Files:**
- Create: `apps/web/src/lib/{api.ts,api.test.ts,api-types.ts,kst.ts,kst.test.ts,format.ts,format.test.ts}`

**Interfaces:**
- Produces (`api.ts`, 서버 전용):

```ts
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: 'unreachable' | 'error' }; // unreachable: 연결 실패·5xx, error: 그 밖의 4xx
export async function apiGet<T>(path: string, params?: Record<string, string | number | undefined>): Promise<ApiResult<T>>;
// requireAccessToken()의 토큰을 붙인다. undefined와 빈 문자열 파라미터는 보내지 않는다. 401이면 redirect('/login').
export async function apiFetch(path: string, init: RequestInit & { accessToken: string }): Promise<Response>; // BFF 경로용, 응답을 그대로 돌려준다
```

- Produces (`api-types.ts`): `.superpowers/sdd/2026-12-08-assistant-chat-api/task-9-report.md`의 예시 응답과 `apps/api/src/*/*.service.ts`의 반환 타입에서 옮긴 타입 — `SpendingSummary`, `SpendingComparison`, `Transaction`, `Recurring`, `DiaryEntry`, `Workout`, `WorkoutSummary`(`running: … | null`, `totalDuration: string | null`), `PersonalRecord`, `ScheduleList`(`{ schedules: Schedule[] }`), `Conversation`, `ConversationDetail`.
- Produces (`kst.ts`):

```ts
export function kstToday(now?: Date): string;                 // '2026-12-09'
export function kstMonth(now?: Date): string;                 // '2026-12'
export function previousMonth(month: string): string;         // '2026-01' → '2025-12'
export function monthRange(month: string): { from: string; to: string }; // '2024-02' → 02-01 ~ 02-29
export function formatScheduleTime(startsAt: string): string; // '2030-06-10T14:00'(API가 준 KST 로컬 시각) → '6월 10일 (월) 14:00'
export function isMonth(value: string | undefined): value is string; // /^\d{4}-(0[1-9]|1[0-2])$/
```

- Produces (`format.ts`): `formatWon(amount: number): string`(`12300 → '12,300원'`, `-4500 → '-4,500원'`, `0 → '0원'`), `formatDistance(meters: number): string`(`5000 → '5.0km'`), `formatDelta(difference: number, baseTotal: number): string`(`'+4,500원 (+12%)'`, 기준이 0이면 비율 생략).

- [ ] **Step 1: 실패하는 테스트** `kst.test.ts` — `kstMonth(new Date('2026-11-30T14:59:59Z')) === '2026-11'`, `kstMonth(new Date('2026-11-30T15:00:00Z')) === '2026-12'`, `kstToday(new Date('2026-12-31T15:00:00Z')) === '2027-01-01'`, `previousMonth('2026-01') === '2025-12'`, `monthRange('2024-02').to === '2024-02-29'`, `monthRange('2026-02').to === '2026-02-28'`, `monthRange('2026-12').to === '2026-12-31'`, `formatScheduleTime('2030-06-10T14:00')`가 `14:00`과 `6월 10일`을 담고 프로세스 시간대(`TZ=America/New_York`로 한 번 더 실행)와 무관, `isMonth('2026-13') === false`.
- [ ] **Step 2: 실패하는 테스트** `format.test.ts`(위 값들), `api.test.ts`(전역 `fetch`를 가짜로) — `'토큰을 Authorization에 붙이고 no-store로 부른다'`, `'빈 파라미터는 보내지 않는다'`(`keywords: ''` → 쿼리에 없음), `'연결 실패는 unreachable'`, `'503은 unreachable'`, `'400은 error'`, `'401은 /login으로 redirect'`.
- [ ] **Step 3:** 구현 → 통과.
- [ ] **Step 4: Commit** `feat(web): API 클라이언트와 한국 시간·금액 표시 함수 추가`

### Task 5: 브라우저용 경로 (BFF)

**Files:**
- Create: `apps/web/src/app/api/conversations/route.ts`(GET, POST), `[id]/route.ts`(GET, DELETE), `[id]/messages/route.ts`(POST), `apps/web/src/app/api/prompts/analyze-month/route.ts`(GET)
- Create: `apps/web/src/lib/bff.ts`, `apps/web/src/lib/bff.test.ts`

**Interfaces:**
- Consumes: `apiFetch`, `getSession`, `env.APP_URL`.
- Produces (`bff.ts`): `forward(request: Request, path: string, options?: { stream?: boolean }): Promise<Response>` — 세션이 없으면 401, `GET`이 아닌데 `Origin !== APP_URL`이면 403, 그 밖에는 메서드·JSON 본문·쿼리를 `apps/api`의 `path`로 넘기고 상태와 본문을 그대로 돌려준다. `Retry-After-chat` 헤더를 보존한다. API에 닿지 않으면 `502 {"error":"unreachable"}`.
- Produces: `stream: true`면 `request.signal`을 upstream `fetch`에 넘기고, 응답 본문 스트림을 변환 없이 돌려주며, 헤더는 `Content-Type`(upstream 그대로), `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`.
- `[id]`는 uuid 형식이 아니면 API를 부르지 않고 404.

- [ ] **Step 1: 실패하는 테스트** `bff.test.ts`(가짜 upstream은 `node:http` 서버) — `'세션 없으면 401이고 upstream을 부르지 않는다'`, `'다른 Origin의 POST는 403'`, `'Origin 없는 POST는 403'`, `'GET은 Origin 없이 통과'`, `'409와 본문을 그대로 돌려준다'`, `'429의 Retry-After-chat을 보존한다'`, `'upstream이 죽어 있으면 502'`, `'스트림: 첫 청크가 upstream이 끝나기 전에 도착한다'`(upstream이 청크 사이 200ms 대기), `'스트림: 클라이언트가 끊으면 upstream 요청도 끊긴다'`(upstream의 `close` 이벤트를 1초 안에 관찰), `'토큰이 응답 헤더와 본문에 없다'`.
- [ ] **Step 2:** 구현 → 통과. 경로 파일은 `forward` 한 줄씩이다. Next.js 16의 Route Handler 문서에서 `params`가 Promise인지, 스트림 응답에 필요한 설정(`dynamic`)이 있는지 확인한다.
- [ ] **Step 3:** `next.config.ts`에 압축이 스트림을 묶지 않는지 확인하고, 묶으면 끄고 이유 주석.
- [ ] **Step 4: Commit** `feat(web): 대화와 프롬프트를 API로 넘기는 경로 추가`

### Task 6: 공통 뼈대 (사이드바, 빈 상태, 오류)

**Files:**
- Create: `apps/web/src/app/(app)/layout.tsx`, `apps/web/src/components/{app-sidebar.tsx,conversation-list.tsx,ask-bar.tsx,empty.tsx,load-error.tsx}`, `apps/web/src/components/chat/chat-context.tsx`
- Create: `apps/web/src/app/(app)/error.tsx`
- Test: `apps/web/src/components/{empty,load-error}.test.tsx`(Testing Library + jsdom을 vitest에 추가)

**Interfaces:**
- Consumes: `apiGet<Conversation[]>('/conversations')`.
- Produces: `(app)` 레이아웃 = shadcn `Sidebar`(홈 `/`, 지출 `/spending`, 일기 `/diary`, 운동 `/workouts`, 일정 `/schedules`, 대화 기록, 로그아웃 폼 `POST /auth/logout`) + 본문 + 아래 고정 `AskBar` + 오른쪽 대화 패널 자리(`<ChatPanel />`는 Task 9, 여기서는 빈 자리).
- Produces (`chat-context.tsx`, 클라이언트): `ChatProvider`, `useChatPanel(): { open: boolean; conversationId: string | null; openConversation(id: string): void; startWith(text: string): void; close(): void; pendingText: string | null }` — `AskBar`의 제출과 사이드바의 대화 클릭이 이것만 부른다.
- Produces: `<Empty />`(`기록이 없습니다`, `message` prop으로 바꿀 수 있다), `<LoadError />`(`데이터를 불러오지 못했습니다.` + `다시 시도` 버튼 = `router.refresh()`).
- 대화 목록을 못 불러오면 사이드바 그 자리에만 `<LoadError />`가 나오고 페이지는 그려진다.

- [ ] **Step 1: 실패하는 테스트** — `'Empty는 기록이 없습니다를 보인다'`, `'LoadError의 다시 시도가 refresh를 부른다'`.
- [ ] **Step 2:** 구현. 폰 너비(375px)에서 사이드바가 접히는지는 shadcn `Sidebar`의 기본 동작을 쓴다.
- [ ] **Step 3:** `dev`로 띄워(세션 쿠키 없이) `/`가 `/login`으로 가는 것을 `curl -sI`로 확인.
- [ ] **Step 4: Commit** `feat(web): 사이드바와 공통 빈 상태·오류 표시 추가`

### Task 7: 홈과 지출 페이지

**Files:**
- Create: `apps/web/src/app/(app)/page.tsx`, `apps/web/src/app/(app)/spending/page.tsx`
- Create: `apps/web/src/components/spending/{category-chart.tsx,transactions-table.tsx,recurring-list.tsx,month-picker.tsx,analyze-button.tsx}`, `apps/web/src/components/home/*-card.tsx`
- Create: `apps/web/src/lib/search-params.ts`, `search-params.test.ts`

**Interfaces:**
- Consumes: `apiGet`, `kst.ts`, `format.ts`, `useChatPanel().startWith`.
- Produces (`search-params.ts`): `spendingParams(searchParams, now): { month: string; from?: string; to?: string; text?: string; category?: string }` — `month`가 없거나 `isMonth`가 아니면 `kstMonth(now)`. 거래 표의 기간이 없으면 그 달의 `monthRange`.
- 홈: 카드 4개를 `Promise.all`로 받는다 — 지출(`/spending/compare?month=이번 달` → `total`, `formatDelta(difference, baseTotal)`), 달리기(`/workouts/summary?from=달 첫날&to=달 끝날` → `running`이 `null`이면 `<Empty message="이번 달 달리기 기록이 없습니다" />`), 일정(`/schedules?limit=5`), 일기(`/diary?limit=3`). 카드 하나가 실패해도 나머지는 그려진다(카드 안에 `<LoadError />`). 카드 전체가 링크다.
- 지출: 달 선택(이전·다음 달 링크, `?month=`), 총액과 전월 대비(`/spending/compare`), 카테고리 차트(`/spending/summary`의 `byCategory`, shadcn chart 막대), 상위 가맹점(`topMerchants`), 거래 표(`/spending/transactions`, GET 폼: 기간·카테고리·가맹점 검색, `limit=200`), 정기 결제(`/spending/recurring`), `이번 달 지출 분석` 버튼(`/api/prompts/analyze-month?month=` 응답의 문장을 `startWith`로 보낸다 — 응답 필드 이름은 `apps/api/src/chat/prompts.controller.ts`에서 확인).
- `count === 0`인 달은 차트·표 대신 `<Empty />`. 카테고리 선택지는 `apps/api/src/spending/categories.ts`의 목록을 웹 상수로 옮기고, 두 목록이 같은지 테스트가 API 파일을 읽어 비교한다.

- [ ] **Step 1: 실패하는 테스트** `search-params.test.ts` — `'month가 없으면 한국 시간의 이번 달'`(now = `2026-11-30T15:00:00Z` → `2026-12`), `'잘못된 month는 이번 달로'`(`2026-13`, `abc`), `'기간이 없으면 그 달 전체'`, `'카테고리 목록이 API와 같다'`.
- [ ] **Step 2: 실패하는 테스트**(컴포넌트) — `'거래 표는 환불을 음수로 보인다'`(`-4,500원`), `'거래가 없으면 기록이 없습니다'`, `'달리기 기록이 없는 홈 카드'`.
- [ ] **Step 3:** 구현 → 통과.
- [ ] **Step 4: Commit** `feat(web): 홈과 지출 페이지 추가`

### Task 8: 일기, 운동, 일정 페이지

**Files:**
- Create: `apps/web/src/app/(app)/{diary,workouts,schedules}/page.tsx`, `apps/web/src/components/{diary,workouts,schedules}/*.tsx`
- Modify: `apps/web/src/lib/search-params.ts`, `search-params.test.ts`
- Create: `apps/web/src/lib/group-schedules.ts`, `group-schedules.test.ts`

**Interfaces:**
- Produces: `diaryParams`, `workoutParams`, `scheduleParams` — 날짜 형식(`YYYY-MM-DD`)이 아니거나 `from > to`인 값은 버린다(API의 400을 페이지 오류로 만들지 않는다).
- Produces: `groupByDate(schedules: Schedule[]): { date: string; items: Schedule[] }[]` — `startsAt`의 앞 10글자로 묶고 입력 순서를 유지한다.
- 일기: 최신순 목록(날짜, 내용, 태그 배지), GET 폼(키워드 — 쉼표로 여러 개, 기간). 키워드가 비면 파라미터를 보내지 않는다.
- 운동: 기간(기본은 올해 1월 1일~오늘, 한국 시간), 종목별 횟수와 `totalDuration`(`null`이면 `-`), 달리기 요약(`running`이 `null`이면 `<Empty />`), 월별 횟수 차트(`byMonth`, 종목별 누적 막대), 최고 기록 4칸(`record`가 `null`이면 `기록 없음`), 운동 목록(`/workouts?limit=100`).
- 일정: 기본은 다가오는 일정(`from` 생략). 기간을 고르면 `from`·`to`를 보낸다(지난 일정 포함). 날짜별 묶음에 제목, `formatScheduleTime`, 장소, 메모. 알림 상태는 보이지 않는다.

- [ ] **Step 1: 실패하는 테스트** — `'from이 to보다 뒤면 둘 다 버린다'`, `'2026-02-30 같은 형식만 맞는 날짜'`는 API에 맡기지 않고 버린다, `'키워드 "미용실, ,염색"은 미용실,염색으로'`, `'운동 기본 기간은 한국 시간의 올해'`(now = `2026-12-31T15:00:00Z` → `2027-01-01`~`2027-01-01`), `groupByDate`(같은 날 둘, 다른 날 하나, 빈 배열).
- [ ] **Step 2:** 구현 → 통과.
- [ ] **Step 3: Commit** `feat(web): 일기·운동·일정 페이지 추가`

### Task 9: 대화 패널

**Files:**
- Create: `apps/web/src/components/chat/{chat-panel.tsx,message-list.tsx,tool-line.tsx,chat-error.ts,chat-error.test.ts,tool-labels.ts,tool-labels.test.ts,history.ts,history.test.ts,transport.ts}`
- Modify: `apps/web/src/app/(app)/layout.tsx`, `apps/web/src/components/conversation-list.tsx`(삭제 버튼)

**Interfaces:**
- Consumes: `useChatPanel`, `/api/conversations*`, `useChat`·`DefaultChatTransport`(튜토리얼 "In the browser" 절의 `prepareSendMessagesRequest`와 같은 모양, `api: /api/conversations/${id}/messages`).
- Produces (`tool-labels.ts`): `TOOL_LABELS: Record<string, string>`(22개, 예: `'summarize-spending': '지출 요약 조회 중'`, `'add-schedule': '일정 추가 중'`), `toolLabel(name): string`(모르는 이름은 `작업 중`).
- Produces (`history.ts`): `toUIMessages(detail: ConversationDetail): UIMessage[]` — 저장된 `ModelMessage`(user 텍스트, assistant 텍스트·tool-call, tool 결과)를 `useChat`이 스트림으로 만드는 것과 같은 parts 모양으로 바꾼다. `INTERRUPTED_NOTE`로 시작하는 assistant 텍스트는 `끊긴 답변` 표시로 바꾼다.
- Produces (`chat-error.ts`): `class ChatHttpError extends Error { status: number; retryAfterSeconds?: number }`, `chatErrorMessage(error: unknown, now?: Date): string` — 409 `이미 답변을 쓰고 있습니다. 끝난 뒤에 다시 보내 주세요.`, 429 `한 시간에 보낼 수 있는 메시지를 다 썼습니다. HH:MM 이후에 다시 보낼 수 있습니다.`(`Retry-After-chat` 초 → 한국 시간), 401 `로그인이 끝났습니다. 다시 로그인해 주세요.`, 400 `메시지가 너무 깁니다(최대 30,000자).`, 그 밖 `문제가 생겼습니다. 잠시 뒤에 다시 시도해 주세요.` 스트림 안의 `error` 청크 문구는 서버가 준 그대로 보인다.
- 동작: 새 대화는 첫 전송 때 `POST /api/conversations`(제목 = 첫 메시지 앞 40자)로 만들고 그 id로 보낸다. 답변 중에는 입력을 막고 `중단` 버튼(`stop()`). 끝남·오류·중단 모두에서 `router.refresh()`와 대화 목록 갱신을 한다. 마지막 assistant 메시지에 텍스트가 없으면 `답변이 끝까지 작성되지 않았습니다.`를 보인다. 입력은 30,000자에서 막는다. 대화 삭제는 확인 뒤 `DELETE`, 열려 있던 대화면 패널을 비운다.

- [ ] **Step 1: 실패하는 테스트** `tool-labels.test.ts` — `'API의 Tool 22개에 전부 문구가 있다'`(`apps/api/src/*/*.tools.ts`를 읽어 `name: '…'`을 뽑아 `Object.keys(TOOL_LABELS)`와 집합 비교, 22개), `'모르는 Tool은 작업 중'`.
- [ ] **Step 2: 실패하는 테스트** `history.test.ts`(입력은 `apps/api` e2e가 저장하는 모양 — `test/chat.e2e-spec.ts`의 기대값에서 옮긴다) — `'질문·Tool 호출·결과·답변 4개가 메시지 2개가 된다'`, `'끊긴 턴은 끊긴 답변 표시'`, `'빈 대화는 빈 배열'`; `chat-error.test.ts` — 위 문구 다섯 가지와 `'Retry-After-chat 1800초, 지금 14:10 KST → 14:40'`.
- [ ] **Step 3:** 구현. AI SDK UI 문서에서 `useChat`의 `status`, `stop`, `error`, 초기 메시지 주입, Tool part의 타입 이름(`tool-<name>`)과 상태 값을 확인하고 쓴다. transport의 `fetch`를 감싸 2xx가 아니면 `ChatHttpError`를 던진다.
- [ ] **Step 4: 컴포넌트 테스트** — `'Tool이 도는 동안 문구 한 줄을 보인다'`, `'답변 중에는 입력이 막히고 중단이 보인다'`, `'오류 뒤에도 refresh를 부른다'`.
- [ ] **Step 5: Commit** `feat(web): 대화 패널 추가`

### Task 10: 띄워서 확인, 문서

**Files:**
- Create: `apps/web/e2e/{smoke.spec.ts,global-setup.ts}`, `apps/web/playwright.config.ts`, `apps/web/README.md`
- Modify: `apps/web/package.json`(`test:e2e`), 루트 `README.md`(없으면 생성: 두 앱을 띄우는 순서)

**Interfaces:**
- Consumes: `apps/api/test/support/issuer.ts`의 `startIssuer`(테스트 키로 서명한 토큰), `sealSession`.
- `global-setup.ts`: 테스트 발급자를 띄우고, `apps/api`를 `AI_MODEL=fake`·`DATABASE_URL=…/assistant_test`·발급자의 JWKS로, `apps/web`을 테스트용 `SESSION_SECRET`으로 띄운다. `DATABASE_URL`은 `assertTestDatabase`를 통과해야 한다. 브라우저에는 테스트 토큰을 봉한 `ac_session` 쿠키를 넣는다(로그인 화면을 거치지 않는다 — 설계 9절: 가짜 OIDC 발급자는 만들지 않고, 자동화는 테스트 키 토큰을 쓴다).

**10a (준비 없이 한다):**

- [ ] **Step 1: Playwright 테스트** — `'쿠키가 없으면 로그인 화면'`, `'홈에 카드 4개'`(시드한 가짜 데이터의 금액이 보인다), `'지출 페이지의 달 이동'`, `'빈 달은 기록이 없습니다'`, `'일정을 물으면 답이 스트리밍되고 조회 문구가 보인다'`(가짜 모델: `일정` → `list-schedules` → `(fake) 일정 N건`), `'대화가 사이드바에 생기고 다시 열면 내용이 있다'`, `'대화 삭제'`, `'API를 내리면 오류 문구와 다시 시도'`, `'document.cookie에 ac_session이 없다'`, `'폭 375px에서 가로 스크롤이 없다'`.
- [ ] **Step 2:** `pnpm --filter web test:e2e` 통과. 통과한 테스트 수를 보고에 적는다.
- [ ] **Step 3:** `README.md` — 준비(Authentik 리다이렉트 주소, `.env.local`), 실행 순서, 스크립트, 환경변수 표, 알려진 한계(갱신 단일 실행이 프로세스 메모리라 인스턴스 하나 기준, 세션 30일 뒤 재로그인, 배포는 범위 밖).
- [ ] **Step 4: Commit** `test(web): 띄워서 확인하는 시나리오와 README 추가`

**10b (Task 0 뒤, 사람과 같이):**

- [ ] 실제 Authentik으로 로그인 → 홈 → 각 페이지. 개발자 도구에서 `ac_session`이 `HttpOnly`인지, 크기가 4,096 미만인지 확인.
- [ ] 액세스 토큰 만료(Authentik 설정 시간) 뒤 새로고침해도 로그인이 유지되는지, 탭 두 개를 동시에 새로고침해도 유지되는지.
- [ ] 실제 모델로: "내일 3시에 치과 추가해 줘" 뒤 일정 페이지가 새로고침 없이 바뀌는지, 답변 중 `중단`, 로그아웃 뒤 뒤로 가기.
- [ ] 하지 못한 항목은 못 했다고 README나 보고에 적는다.

---

## 범위 밖 (이 계획에서 하지 않는다)

페이지에서의 직접 쓰기, 파일 첨부, 답변 안의 차트 카드, 배포(Docker, gitops), 다크 모드 전환 버튼, 대화 제목 수정, 대화 목록 100개 초과분 페이지 넘김.
