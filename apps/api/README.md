# assistant-chat API

개인 비서 웹 앱의 백엔드(NestJS). 로그인한 한 사람의 대화를 저장하고, 모델(Anthropic)이 지출·일기·운동·일정 Tool을 불러 답하게 하며, 같은 데이터를 대시보드용 GET 조회로도 내준다. 인증은 Authentik이 발급한 토큰을 검증만 한다(토큰 발급·세션 없음). 대화 테이블은 `chat` 스키마에 있고, 도메인 테이블(`public`)은 `assistant-mcp`의 것을 같은 DB에서 쓴다.

## 로컬 실행 순서

1. Docker PostgreSQL 18을 띄운다 (비밀번호는 버려도 되는 값).

   ```sh
   docker run -d --name assistant-chat-db -p 127.0.0.1:5432:5432 -e POSTGRES_PASSWORD=assistant postgres:18
   docker exec assistant-chat-db createdb -U postgres assistant
   docker exec assistant-chat-db createdb -U postgres assistant_test   # e2e 테스트용
   ```

2. 도메인 테이블과 `chat` 마이그레이션을 로컬 DB에 적용한다. `localhost`가 아닌 `DATABASE_URL`은 거부한다.

   ```sh
   DATABASE_URL=postgres://postgres:assistant@localhost:5432/assistant pnpm --filter api db:setup-local
   ```

3. `apps/api/.env.example`을 `apps/api/.env`로 복사하고 빈 값(`OIDC_*`, `ANTHROPIC_API_KEY`)을 채운다. API 키 없이 보려면 `AI_MODEL=fake`로 바꾸고 `ANTHROPIC_API_KEY=`는 비워 둔 채로 둬도 된다.
4. `pnpm --filter api start:dev` (감시 모드). 한 번만 띄우려면 `pnpm --filter api start`, 빌드 결과로는 `pnpm --filter api build` 뒤 `start:prod`.

## 환경변수

`src/config.ts`의 `envSchema`가 시작할 때 검증한다. 틀리면 서버가 뜨지 않고 이유를 한 줄로 알려준다. `.env`에서 값 없이 비워 둔 `OIDC_TOKEN_TYPE=`, `ANTHROPIC_API_KEY=`는 그 줄이 없는 것과 같다(기본값을 쓰거나 없는 것으로 본다).

| 이름 | 필수 / 기본값 | 뜻 |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, `production`. production이면 로그가 한 줄 JSON이고 `AI_MODEL=fake`를 거부한다. |
| `PORT` | `3000` | 서버 포트. |
| `DATABASE_URL` | 필수 | PostgreSQL 주소(URL 형식). |
| `OIDC_ISSUER` | 필수 | 토큰의 `iss`와 같은 issuer URL. |
| `OIDC_JWKS_URL` | 필수 | 서명 키 주소(`jwks_uri`). |
| `OIDC_AUDIENCE` | 필수 | 토큰의 `aud`. |
| `OIDC_TOKEN_TYPE` | `at+jwt` (비우면 기본값) | 토큰의 `typ` 헤더. 기본값에서 바꾼 값: Authentik은 `JWT`를 보내므로 `JWT`로 둔다. |
| `AI_MODEL` | `claude-opus-5-5` | Anthropic 모델 id, 또는 대본 모델 `fake`(키 불필요, production 불가). |
| `ANTHROPIC_API_KEY` | `AI_MODEL`이 `fake`가 아니면 필수 (비우면 없는 것) | Anthropic API 키. 값을 출력하거나 커밋하지 않는다. |
| `AI_MAX_OUTPUT_TOKENS` | `8000` | 모델 호출 한 번의 최대 출력 토큰, 1~16000. |
| `OIDC_CLIENT_ID` | (스크립트 전용) 없으면 `OIDC_AUDIENCE` | `dev:token`만 읽는다. 서버는 읽지 않는다. 로그인에 쓰는 client id. |

## Authentik 애플리케이션과 개발용 토큰

Authentik에 애플리케이션과 provider를 새로 만든다.

- Provider: OAuth2/OpenID, Client type **Public**(PKCE를 쓴다, 비밀키 없음).
- Redirect URI: `http://localhost:8787/callback` (strict).
- Subject mode: 기존 `assistant-mcp` provider와 **같게** 둔다. 이래야 같은 사람의 `sub`가 같아서 `assistant-mcp`가 저장한 데이터가 이 API에서 같은 주인으로 보인다.
- Scopes: `openid`, `offline_access`를 허용한다(`dev:token`은 `openid`만 요청하고 refresh token은 쓰지 않는다).
- 만든 뒤 `OIDC_ISSUER`, `OIDC_JWKS_URL`(issuer 아래 `.well-known/openid-configuration`의 `jwks_uri`), `OIDC_AUDIENCE`(client id와 같으면 `OIDC_CLIENT_ID`는 비움)를 `.env`에 채운다.

손으로 API를 부르려면:

```sh
pnpm --filter api dev:token
curl -H "Authorization: Bearer $(cat apps/api/.dev-token)" localhost:3000/me
```

`dev:token`은 브라우저에서 로그인(authorization code + PKCE)하고 토큰을 `apps/api/.dev-token`에 저장한다(`.gitignore`에 있음). 터미널에는 토큰이 아니라 `sub`와 만료 시각만 찍는다. `sub`가 없는 토큰(API가 401로 거부한다)은 저장하지 않고 실패로 끝난다. 파일은 매번 지우고 권한 `600`으로 새로 만든다.

## 테스트

```sh
pnpm --filter api typecheck
pnpm --filter api test        # 단위 테스트(DB 불필요)
TEST_DATABASE_URL=postgres://postgres:assistant@localhost:5432/assistant_test pnpm --filter api test:e2e
```

`TEST_DATABASE_URL`이 없으면 서버가 필요한 e2e 스펙은 건너뛴다(통과가 아니라 skip이다. 건너뛴 개수를 확인한다). e2e는 테이블을 모두 비우므로 `TEST_DATABASE_URL`은 이 컴퓨터(`localhost`, `127.0.0.1`, `[::1]`)의 `postgres://`·`postgresql://` 주소이고 DB 이름이 `_test`로 끝나야 한다(localhost로 포워딩한 운영 DB를 막는다). 스펙 파일들이 한 DB를 같이 쓰므로 `vitest.config.e2e.ts`가 파일을 병렬로 돌리지 않는다.

## HTTP 표면

`/health/live`를 뺀 모든 라우트는 `Authorization: Bearer <토큰>`이 필요하다(없거나 틀리면 401). 모든 조회는 토큰의 사용자 것만 돌려준다. 검증 실패는 400이고 본문은 `{"message":["<필드>: <사유>"],"error":"Bad Request","statusCode":400}`.

429는 두 가지다. 모든 라우트에서 IP당 분당 300회를 넘으면 429와 `Retry-After` 헤더(초), `POST /conversations/:id/messages`에서 사용자당 시간당 30회를 넘으면 429와 `Retry-After-chat` 헤더(초). 채팅 한도는 IP 한도와 따로 센다.

| 메서드 | 경로 | 입력 | 상태 코드 |
| --- | --- | --- | --- |
| GET | `/health/live` | 없음(토큰 불필요, DB·모델을 건드리지 않음) | 200 `{"status":"ok"}` |
| GET | `/me` | | 200 `{"id":"<sub>"}`, 401 |
| POST | `/conversations` | body `{ "title"?: string }` (1~200자, 기본 `새 대화`) | 201 대화, 400, 401 |
| GET | `/conversations` | | 200 최근 수정 순 최대 100개, 401 |
| GET | `/conversations/:id` | `id`는 uuid | 200 대화와 `messages`, 400, 401, 404 |
| DELETE | `/conversations/:id` | | 204, 400, 401, 404 |
| POST | `/conversations/:id/messages` | body `{ "text": string }` (1~30,000자, NUL 불가) | 200 SSE 스트림, 400, 401, 404, 409(이 대화에서 아직 답변 중), 429(사용자당 시간당 30회, `Retry-After-chat`) |
| GET | `/prompts/analyze-month` | `month=YYYY-MM` | 200 `{"text":"..."}`(`assistant-mcp`의 `analyze-month` 문장), 400, 401 |
| GET | `/spending/summary` | `month=YYYY-MM` (필수) | 200, 400, 401 |
| GET | `/spending/compare` | `month` (필수), `baseMonth` (기본 전월) | 200, 400, 401 |
| GET | `/spending/transactions` | `from`, `to`(날짜, `from <= to`), 검색 필터, `limit` 1~200 (기본 50) | 200 배열, 400, 401 |
| GET | `/spending/recurring` | `months` 3~24 (기본 6), `minMonths` 2~24 (기본 3, `months` 이하), `through` | 200, 400, 401 |
| GET | `/diary` | `keywords`(쉼표로 구분), `from`, `to`, `limit` 1~100 (기본 20) | 200 배열, 400, 401 |
| GET | `/workouts` | `from`, `to`, `kind`, `limit` 1~200 (기본 50) | 200 배열, 400, 401 |
| GET | `/workouts/summary` | `from`, `to` | 200, 400, 401 |
| GET | `/workouts/records` | 없음 | 200 (항상 5K·10K·하프·풀 네 항목) , 401 |
| GET | `/schedules` | `from`, `to`(KST `YYYY-MM-DDTHH:mm`), `limit` 1~200 (기본 50) | 200 `{"schedules":[...]}`, 400, 401 |

`/schedules`는 `from`을 빼면 "지금부터"라 지난 일정이 안 나온다. `/spending/recurring`은 `through`를 빼면 가장 최근 거래의 달이 기준이다. 쿼리의 `owner`는 무시한다. 필터 이름의 전체 목록은 각 컨트롤러(`src/*/*.controller.ts`)와 Tool 스키마(`src/*/*.tools.ts`)에 있다.

대시보드 응답 예(가짜 데이터):

```
GET /spending/summary?month=2026-11 -> 200
{"month":"2026-11","total":21500,"count":2,"byCategory":[{"category":"구독","total":17000,"count":1},{"category":"카페·간식","total":4500,"count":1}],"topMerchants":[{"merchant":"넷플릭스","total":17000,"count":1},{"merchant":"스타벅스 강남점","total":4500,"count":1}]}

GET /spending/compare?month=2026-11 -> 200
{"month":"2026-11","baseMonth":"2026-10","total":21500,"baseTotal":37000,"difference":-15500,"categories":[{"category":"카페·간식","total":4500,"baseTotal":0,"difference":4500},{"category":"구독","total":17000,"baseTotal":17000,"difference":0},{"category":"쇼핑","total":0,"baseTotal":20000,"difference":-20000}]}

GET /spending/transactions?limit=2 -> 200
[{"id":3,"date":"2026-11-05","merchant":"넷플릭스","amount":17000,"category":"구독","card":null,"memo":null},{"id":4,"date":"2026-11-03","merchant":"스타벅스 강남점","amount":4500,"category":"카페·간식","card":null,"memo":null}]

GET /spending/recurring -> 200
{"from":"2026-06","through":"2026-11","recurring":[{"merchant":"넷플릭스","category":"구독","amount":17000,"months":["2026-09","2026-10","2026-11"],"lastChargedOn":"2026-11-05"}]}

GET /diary?keywords=미용실 -> 200
[{"id":1,"date":"2026-11-03","content":"미용실에 갔다","tags":["미용실"]}]

GET /workouts -> 200
[{"id":2,"date":"2026-11-04","kind":"yoga","distanceM":null,"durationS":3600,"memo":null,"duration":"1:00:00","pace":null},{"id":1,"date":"2026-11-03","kind":"running","distanceM":5000,"durationS":1500,"memo":null,"duration":"25:00","pace":"5:00/km"}]

GET /workouts/summary -> 200
{"from":null,"to":null,"byKind":[{"kind":"running","count":1,"lastDoneOn":"2026-11-03","totalDuration":"25:00"},{"kind":"yoga","count":1,"lastDoneOn":"2026-11-04","totalDuration":"1:00:00"}],"running":{"count":1,"totalDistanceM":5000,"totalDuration":"25:00","averagePace":"5:00/km","longest":{...},"fastest":{...}},"byMonth":[{"month":"2026-11","kind":"running","count":1},{"month":"2026-11","kind":"yoga","count":1}]}

GET /workouts/records -> 200
[{"distance":"5K","meters":5000,"record":{"id":1,"date":"2026-11-03","kind":"running","distanceM":5000,"durationS":1500,"memo":null,"duration":"25:00","pace":"5:00/km"}},{"distance":"10K","meters":10000,"record":null},{"distance":"하프","meters":21097,"record":null},{"distance":"풀","meters":42195,"record":null}]

GET /schedules -> 200
{"schedules":[{"id":1,"title":"진료","startsAt":"2030-06-10T14:00","place":"강남역","memo":null,"reminders":{"dayBefore":"pending","hourBefore":"pending"}}]}
```

(`/workouts/summary`의 `longest`, `fastest`는 `/workouts` 항목과 같은 모양이라 `{...}`로 줄였다.)

### 메시지 스트림

`POST /conversations/:id/messages`는 AI SDK의 UI message stream(`text/event-stream`, 한 줄에 `data: <JSON>` 이벤트)으로 답한다. 이벤트는 텍스트 조각, Tool 호출과 결과, 끝 표시 순서로 흘러가고, 모델 오류는 `error` 이벤트의 `errorText`로 온다(`비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.` 또는 `문제가 생겼습니다.`). 스트림은 그 턴(질문과 답, Tool 호출·결과)이 DB에 저장된 뒤에 닫히므로, 닫힌 다음에 보내는 메시지는 이전 턴을 기억한다. 확인은 `curl -N`.

## 한도

| 항목 | 값 | 위치 |
| --- | --- | --- |
| 메시지 길이 | 30,000자 | `src/chat/chat.schemas.ts` |
| 채팅 횟수 | 사용자당 시간당 30회(`POST /conversations/:id/messages`만), 넘으면 429와 `Retry-After-chat`(초) | `src/app.module.ts` |
| 모든 라우트(채팅 포함) | IP당 분당 300회, 넘으면 429와 `Retry-After`(초) | `src/app.module.ts` |
| 답변 제한 시간 | 5분(`ANSWER_TIMEOUT_MS = 300_000`), 넘으면 호출을 중단하고 대화를 푼다 | `src/chat/conversations.service.ts` |
| 모델 호출 한 번 | 시간 제한 60초, 재시도 3회 | `src/app.module.ts` |
| 한 답변의 최대 단계(모델 호출) | 10 (`maxSteps`) | `src/app.module.ts` |
| 한 답변의 토큰 예산(입력+출력) | 300,000 | `src/app.module.ts` |
| 모델 호출 한 번의 출력 토큰 | 8,000 (`AI_MAX_OUTPUT_TOKENS`) | `src/config.ts` |
| 모델에 보내는 이전 대화 | 추정 20,000 토큰까지 최근 것부터 | `src/chat/conversations.service.ts` |

## 알려진 한계

- 답변이 끊길 때(시간 초과, 연결 끊김, 오류) 아직 실행 중이던 Tool은 기록에 남지 않는다. 끝난 Tool 호출만 대화에 남는다.
- 사용 횟수 제한(throttler)은 인스턴스 메모리에서 센다. 재시작하면 0으로 돌아가고 인스턴스끼리 공유하지 않는다. 인증의 상태 저장소도 메모리다.
- Tool 결과는 저장된 턴에 그대로 남는다(대화 조회 응답과 이후 모델 입력에 들어간다).
- 도메인 코드(지출, 일기, 운동, 일정과 테이블 정의)는 `assistant-mcp@ff7ce86`의 **복사본**이다. 원본이 바뀌면 손으로 맞춰야 한다. 원본의 테이블이 바뀌면 복사한 테이블 정의가 실제 DB와 어긋나 깨진다(자동으로 알려주는 장치가 없다).
- 대화 목록은 최대 100개만 돌려준다.
- 프로세스가 뜬 뒤 발급자의 서명 키 주소(`OIDC_JWKS_URL`)에 한 번도 닿지 못한 상태에서 JWT가 오면 401이 아니라 500이다(한 번 받은 키는 캐시하므로 그 뒤의 일시 장애는 영향이 없다). 웹 앱 계획에서 503으로 바꿀 예정이다.
- 이전 대화 예산은 토큰을 글자 수 ÷ 4로 추정한다. 한국어는 글자당 토큰이 더 많아 실제보다 적게 센다. 실제 모델로 재어 볼 예정이다.

## 운영 마이그레이션 (사용자가 직접 실행)

운영 DB에 적용하는 일은 **사용자(주인)가 직접** 한다. 에이전트는 실행하지 않는다. 웹 앱을 로컬에서 확인한 뒤로 미뤄도 된다.

`chat` 스키마와 두 테이블만 만든다. `public`의 도메인 테이블에는 손대지 않는다. 마이그레이터가 SQL 파일 밖에서 만드는 것: `CREATE SCHEMA IF NOT EXISTS "chat"`, 그리고 기록 테이블 `chat.__migrations`. `apps/api/drizzle/20261208082748_chat/migration.sql` 전문:

```sql
CREATE TABLE "chat"."conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"answering_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat"."messages" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chat"."messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversation_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"tokens" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "conversations_owner_id_updated_at_idx" ON "chat"."conversations" ("owner_id","updated_at");--> statement-breakpoint
CREATE INDEX "messages_conversation_id_id_idx" ON "chat"."messages" ("conversation_id","id");--> statement-breakpoint
ALTER TABLE "chat"."messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat"."conversations"("id") ON DELETE CASCADE;
```

1. 사전 확인 (읽기 전용): 접속 계정이 스키마를 만들 수 있는지. `true`여야 한다.

   ```sql
   select has_database_privilege(current_user, current_database(), 'CREATE');
   ```

2. 적용 (`nest build` 뒤 `dist/migrate.js`를 돌린다):

   ```sh
   DATABASE_URL=<운영 주소> pnpm --filter api db:migrate
   ```

   `<운영 주소>`에는 비밀번호가 들어 있으니 명령줄에 그대로 쓰지 않는다(셸 기록에 남는다). 예를 들어 `read -rs DATABASE_URL && export DATABASE_URL`로 입력받은 뒤(화면에 보이지 않는다) `pnpm --filter api db:migrate`만 실행하고, 끝나면 `unset DATABASE_URL`. 저장소 밖의 권한 `600` 파일에 두고 읽어 들여도 된다.

   성공하면 `Migrations applied`.

3. 적용 뒤 확인 (읽기 전용):

   ```sql
   select table_name from information_schema.tables where table_schema = 'chat' order by 1;
   -- conversations, messages, __migrations 세 개
   select count(*) from chat.conversations;  -- 0
   select count(*) from chat.messages;       -- 0
   select count(*) from public.transactions;  select count(*) from public.merchant_categories;
   select count(*) from public.diary_entries; select count(*) from public.workouts;
   select count(*) from public.schedules;  -- 다섯 개 모두 적용 전에 적어 둔 값과 같아야 한다
   ```

   도메인 테이블 다섯 개(`src/database/domain.schema.ts`)의 행 수는 **적용 전에 같은 쿼리로 미리 세어 적어 두고** 적용 뒤와 비교한다.

4. 되돌리기: 대화만 사라지고 도메인 데이터에는 영향이 없다.

   ```sql
   drop schema chat cascade;
   ```

## 남은 확인

미완료 (사용자 준비 대기). Authentik 애플리케이션 등록과 `ANTHROPIC_API_KEY`가 `apps/api/.env`에 들어온 뒤에 한다.

- 미완료 (사용자 준비 대기): `.dev-token`의 실제 토큰으로 인증된 호출(`/me`, 대화 생성·메시지 스트림·조회, `/spending/summary`, `/schedules`).
- 미완료 (사용자 준비 대기): 실제 모델 시나리오 여섯 가지(일정 추가, 운동+일기, 200줄 명세서 가져오기, 월 지출 분석, 모호한 삭제 되묻기, 지목한 삭제 실행).
- 미완료 (사용자 준비 대기): 새 provider의 `sub`가 `assistant-mcp`의 `sub`와 같은지 대조.
- 미완료 (사용자 준비 대기): 운영 마이그레이션 적용(위 절차).
