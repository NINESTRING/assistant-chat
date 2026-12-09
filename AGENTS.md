# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only. A CommonJS project loads them through `require(esm)`, which needs Node.js 20.19+ or 22.12+, and doesn't have to convert (https://docs.nestjs.com/migration-guide.md).

When a task says how to test, follow it. When it says nothing, cover the behaviour you change with focused tests rather than adding broad e2e suites.

## Layout

A chat backend for the personal assistant, after https://docs.nestjs.com/tutorials/ai-chat-backend.md. This is a pnpm monorepo: the NestJS API is in `apps/api` (`pnpm --filter api <script>`: `typecheck`, `test`, `test:e2e`, `build`, `start`, `start:dev`). `apps/api/src/main.ts` boots `AppModule` (`src/app.module.ts`); `src/config.ts` holds `envSchema`, the validated environment, and `apps/api/.env.example` lists its variables. Each feature is a module under `apps/api/src/`. Unit tests (`*.spec.ts`) sit beside the code in `src/`; e2e tests (`*.e2e-spec.ts`) are in `apps/api/test/`.

The web app is in `apps/web` (`pnpm --filter web <script>`: `dev`, `build`, `start`, `typecheck`, `lint`, `test`, `test:e2e`): Next.js with shadcn/ui on port 3001. The browser talks only to it; it calls `apps/api` with the session's bearer token. `src/lib/env.ts` holds its validated environment and `apps/web/.env.example` lists the variables. Unit tests (`*.test.ts`, `*.test.tsx`) sit beside the code. Its Next.js is newer than you know: read `apps/web/node_modules/next/dist/docs/` before using an API.

The domain code (spending, diary, workouts, schedules) is a copy of `assistant-mcp@ff7ce86`. When the original changes, the copy is brought in line by hand.

This project is ESM: in `apps/api` relative imports end in `.js` (`apps/web` resolves them through Next's bundler and leaves the extension off), and `__dirname` doesn't exist (use `import.meta.dirname`).

## Workflow for new features

For a new feature or a change that spans several files, follow these steps before writing code:

1. Spec: briefly write down the goal, the behaviour, the edge cases and what is out of scope, and get my confirmation.
2. Plan: list the files you will touch and the small steps you will take, and get my approval.
3. Implement: work step by step, and write the tests first where you can.
4. Verify: run the tests and show the results before saying the work is done.

Skip this for bug fixes and one- or two-line changes.

## Review

I don't read every line of a change; I check what is hard to undo or does harm when wrong. When you finish a task, end your report with a short "Review" section that goes through each item below and says what the change does there, or "untouched". Quote the line or file, don't paraphrase it.

1. Owner boundary: every new or changed service method takes the owner and puts it in the `WHERE` clause; the owner comes only from the verified token's `sub`, read with `@CurrentUser('id')` in controllers and agent functions, never from model input or a request parameter.
2. Migrations: paste the generated SQL. Call out `DROP`, a rename that drizzle generated as drop and add, a new `NOT NULL` or unique constraint on a table with rows, and anything else that loses or rejects existing data.
3. Tool and API surface: new or changed agent function names, descriptions and input schemas as the model reads them (they must stay identical to assistant-mcp's tools), the chat instructions, and new or changed HTTP routes, query/body schemas and the SSE stream, the web's own routes (`/api/*`, `/auth/*`) included. A renamed route or a removed field breaks the web app: say so, and use `!` and `BREAKING CHANGE:` in the commit.
4. Side effects: paid model provider calls, deletes, or anything that runs on a schedule (schedule reminders are sent by assistant-mcp, not this repo). For scheduled work, say what happens on a retry, after a restart, and across time zones, and whether something can run or be sent twice.
5. Configuration and secrets: new or changed environment variables in `apps/api/src/config.ts` and `apps/api/.env.example`, new dependencies and why a Nest first-party package doesn't cover them, and anything that could log a token or personal data.
6. Tests: list the test names you added or changed and the command you ran, with its output. Name the edge cases covered (empty input, date boundaries, another owner's data) and the ones that aren't.

Typecheck, lint and tests are run, not reviewed: a change isn't done until they pass.

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org): `type(scope): description`, with the type in English (`feat`, `fix`, `refactor`, `build`, `docs`, `chore`, ...) and the description and body in Korean. A change that breaks existing setups (a renamed environment variable, a renamed tool) gets `!` after the type and a `BREAKING CHANGE:` footer saying what to change.
