# assistant-chat

개인 비서의 대화 백엔드와 웹 앱을 담은 pnpm 모노레포다. 지출·일기·운동·일정을 웹 페이지로 보고, 같은 화면의 패널에서 비서에게 말로 묻거나 기록을 맡긴다.

- `apps/api`(NestJS): Authentik 토큰을 검증하고, 대화를 저장하며, 모델(Anthropic)이 지출·일기·운동·일정 Tool을 불러 답하게 한다. 같은 데이터를 대시보드용 GET 조회로도 내준다.
- `apps/web`(Next.js, shadcn/ui): 그 데이터를 보기 전용 페이지로 보여 주고, 오른쪽 패널에서 비서와 대화하게 한다. DB에는 붙지 않는다.

도메인 데이터(지출, 일기, 운동, 일정)는 `assistant-mcp`와 같은 DB를 쓴다. 이 저장소가 따로 갖는 것은 대화 테이블(`chat` 스키마)뿐이다.

## 구조

```
브라우저 ──(같은 출처, 세션 쿠키)──> apps/web :3001 ──(Bearer 토큰)──> apps/api :3000 ──> PostgreSQL
                                        │                                │                 ├─ public: 도메인 테이블 (assistant-mcp 소유)
                                        └──────── Authentik (OIDC) ──────┘                 └─ chat: 대화, 메시지
                                                                         └──> Anthropic API
```

- 브라우저는 `apps/web`하고만 말한다. 토큰은 암호화한 `HttpOnly` 쿠키에만 있고, 웹 서버가 `/api/*` 요청에 토큰을 붙여 `apps/api`로 넘긴다.
- `apps/api`는 토큰을 검증만 한다(발급·세션 없음). 모든 조회와 Tool은 토큰의 `sub`가 주인인 데이터만 다룬다.
- 대화 답변은 SSE(AI SDK UI message stream)로 흘러간다.
- 일정 알림 발송은 `assistant-mcp`가 한다. 이 저장소에는 스케줄 작업이 없다.

```
apps/
  api/   NestJS API. 기능마다 src/ 아래 모듈(auth, chat, spending, diary, workouts, schedules, health)
  web/   Next.js 웹 앱. 페이지(홈, 지출, 일기, 운동, 일정)와 대화 패널, /api/*·/auth/* 라우트
docs/    설계 문서와 구현 계획
```

## 필요한 것

- Node.js 22.18 이상, pnpm 12 (`package.json`의 `packageManager`)
- Docker (로컬 PostgreSQL 18)
- Authentik의 OAuth2/OpenID 애플리케이션(공개 클라이언트 + PKCE). 설정은 [apps/api/README.md](apps/api/README.md#authentik-애플리케이션과-개발용-토큰)
- Anthropic API 키. 없으면 `AI_MODEL=fake`(대본 모델)로 띄울 수 있다

## 로컬에서 띄우는 순서

```sh
pnpm install

# 1. DB (비밀번호는 버려도 되는 로컬 값)
docker run -d --name assistant-chat-db -p 127.0.0.1:5432:5432 -e POSTGRES_PASSWORD=assistant postgres:18
docker exec assistant-chat-db createdb -U postgres assistant
DATABASE_URL=postgres://postgres:assistant@localhost:5432/assistant pnpm --filter api db:setup-local

# 2. 환경변수: 복사한 뒤 빈 값을 채운다 (.env, .env.local은 커밋하지 않는다)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 3. 서버 (터미널 두 개)
pnpm --filter api start:dev   # http://localhost:3000
pnpm --filter web dev         # http://localhost:3001
```

브라우저에서 `http://localhost:3001`을 열면 로그인 화면이 나온다. 단계별 설명, 환경변수 표, Authentik 설정은 앱마다 README에 있다.

- [apps/api/README.md](apps/api/README.md): 환경변수, 개발용 토큰, HTTP 표면, 한도, 운영 마이그레이션 절차
- [apps/web/README.md](apps/web/README.md): 환경변수, 브라우저 스모크 테스트, 알려진 한계, 배포할 때 확인할 것

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `pnpm --filter api start:dev` | API 개발 서버(감시 모드, 포트 3000) |
| `pnpm --filter api typecheck` | API 타입 검사 |
| `pnpm --filter api test` | API 단위 테스트(DB 불필요) |
| `pnpm --filter api test:e2e` | API e2e. `TEST_DATABASE_URL`(이 컴퓨터의 `_test`로 끝나는 DB)이 없으면 건너뛴다 |
| `pnpm --filter api db:generate` | 스키마 변경에서 마이그레이션 SQL 생성 |
| `pnpm --filter web dev` | 웹 개발 서버(포트 3001) |
| `pnpm --filter web typecheck` / `lint` | 웹 타입 검사 / ESLint |
| `pnpm --filter web test` | 웹 단위·컴포넌트 테스트 |
| `pnpm --filter web test:e2e` | 브라우저 스모크 테스트(Playwright). 스택 전체를 로컬에서 띄운다 |

두 e2e는 같은 `assistant_test` DB를 쓰므로 동시에 돌리지 않는다.

## assistant-mcp와의 관계

- 도메인 코드(지출, 일기, 운동, 일정과 테이블 정의)는 `assistant-mcp@ff7ce86`의 복사본이다. 원본이 바뀌면 손으로 맞춘다.
- 비서가 쓰는 Tool의 이름·설명·입력 스키마는 `assistant-mcp`의 Tool과 같게 유지한다.
- 같은 사람의 데이터가 같은 주인으로 보이도록 Authentik의 Subject mode를 `assistant-mcp`와 같게 둔다.
- 운영 DB에 적용하는 마이그레이션은 `chat` 스키마만 건드린다. `public`의 도메인 테이블은 이 저장소가 바꾸지 않는다.

## 문서와 규칙

- 설계: [docs/superpowers/specs/2026-12-08-assistant-chat-design.md](docs/superpowers/specs/2026-12-08-assistant-chat-design.md)
- 구현 계획: [API](docs/superpowers/plans/2026-12-08-assistant-chat-api.md), [웹](docs/superpowers/plans/2026-12-09-assistant-chat-web.md)
- 작업 절차, 리뷰 항목, 커밋 규칙(Conventional Commits, 설명은 한국어): [AGENTS.md](AGENTS.md)
