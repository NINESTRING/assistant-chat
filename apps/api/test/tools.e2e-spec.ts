import { existsSync, readFileSync } from 'node:fs';
import { Controller, Inject, Post, Req } from '@nestjs/common';
import { AiService, AiTools } from '@nestjs/ai';
import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import { getDrizzleToken } from '@nestjs/drizzle';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import ts from 'typescript';
import { createDomainDb } from './support/pglite.js';
import { bearer, startIssuer, type TestIssuer } from './support/issuer.js';

/** The MCP server these tools are copied from (`assistant-mcp@ff7ce86`): the comparison runs only where it is checked out. */
const ORIGINAL_SRC = '/Users/ninestring/code/personal/assistant-mcp/src';
const hasOriginal = existsSync(ORIGINAL_SRC);

const EXPECTED = [
  'import-transactions', 'search-transactions', 'update-transaction', 'delete-transaction',
  'summarize-spending', 'compare-months', 'list-recurring', 'set-merchant-category',
  'write-diary', 'search-diary', 'update-diary-entry', 'delete-diary-entry',
  'log-workout', 'list-workouts', 'summarize-workouts', 'personal-records', 'update-workout', 'delete-workout',
  'add-schedule', 'list-schedules', 'update-schedule', 'delete-schedule',
];

/**
 * Test only: an authenticated route that lets the model search the diary as the request's user, as the chat
 * route will. It sits behind the app's real global guards, so the user is the one the bearer token proves.
 */
@Controller('test-only/search-diary')
class SearchDiaryProbeController {
  constructor(@Inject(AiService) private readonly ai: AiService) {}

  @Post()
  async run(@Req() request: unknown) {
    const { text } = await this.ai.generateText({ prompt: '일기 찾아 줘', tools: ['search-diary'], caller: { request } });
    return { text };
  }
}

describe('Tools (e2e)', () => {
  let issuer: TestIssuer;
  let app: NestNodeApplication;
  let closeDb: () => Promise<void>;
  let ALL_TOOLS: (typeof import('../src/chat/tools.js'))['ALL_TOOLS'];
  const model = new FakeModel();

  beforeAll(async () => {
    issuer = await startIssuer();
    process.env.OIDC_ISSUER = issuer.issuer;
    process.env.OIDC_JWKS_URL = issuer.jwksUrl;
    process.env.OIDC_AUDIENCE = issuer.audience;
    process.env.OIDC_TOKEN_TYPE = 'JWT';
    // ConfigModule reads the environment when app.module is imported, so only now.
    const { AppModule } = await import('../src/app.module.js');
    ({ ALL_TOOLS } = await import('../src/chat/tools.js'));
    const { db, close } = await createDomainDb();
    closeDb = close;
    const builder = Test.createTestingModule({ imports: [AppModule], controllers: [SearchDiaryProbeController] });
    const moduleRef = await overrideModels(builder, { default: model })
      .overrideProvider(getDrizzleToken())
      .useValue(db)
      .compile();
    app = moduleRef.createNestApplication<NestNodeApplication>(new NodeAdapter());
    await app.init();
  });

  afterAll(async () => {
    if (!hasOriginal) {
      console.warn(`[tools.e2e] ${ORIGINAL_SRC}가 없어 원본과의 비교를 건너뜀`);
    }
    await app?.close();
    await issuer?.close();
    await closeDb?.();
  });

  it('Tool 22개의 이름이 assistant-mcp와 같다', () => {
    const tools = app.get(AiTools).select(ALL_TOOLS, { caller: {} });
    expect(Object.keys(tools).sort()).toEqual([...EXPECTED].sort());
  });

  it('Tool은 요청한 사용자의 데이터만 본다', async () => {
    const { DiaryService } = await import('../src/diary/diary.service.js');
    const diary = app.get(DiaryService);
    await diary.write('user-a', { date: '2026-12-01', content: 'a가 쓴 일기', tags: ['산책'] });
    await diary.write('user-b', { date: '2026-12-02', content: 'b가 쓴 일기', tags: ['산책'] });
    const probe = (headers: Record<string, string>) =>
      app.inject({ method: 'POST', url: '/test-only/search-diary', headers });
    const searchEverything = { toolCalls: [{ name: 'search-diary', input: {} }] };

    model.reply(searchEverything, 'a 끝');
    const asA = await probe(bearer(await issuer.token({ sub: 'user-a' })));
    expect(asA.statusCode).toBe(201);
    expect(asA.json()).toEqual({ text: 'a 끝' });
    expect(model.lastCall?.toolResults).toEqual([
      expect.objectContaining({
        toolName: 'search-diary',
        output: { entries: [expect.objectContaining({ content: 'a가 쓴 일기' })] },
      }),
    ]);

    model.reply(searchEverything, 'b 끝');
    await probe(bearer(await issuer.token({ sub: 'user-b' })));
    expect(model.lastCall?.toolResults[0].output).toEqual({
      entries: [expect.objectContaining({ content: 'b가 쓴 일기' })],
    });

    // Without a verified token the route, and so the model and its tools, are never reached.
    const callsBefore = model.calls.length;
    expect((await probe({})).statusCode).toBe(401);
    expect((await probe(bearer(await issuer.forged('user-a')))).statusCode).toBe(401);
    expect(model.calls).toHaveLength(callsBefore);
  });

  it('전역 스로틀러는 chat 한도(시간당 30)를 다른 라우트에서 세지 않는다', async () => {
    const headers = bearer(await issuer.token({ sub: 'user-c' }));
    for (let i = 0; i < 31; i++) {
      const res = await app.inject({ method: 'GET', url: '/me', headers });
      expect(res.statusCode).toBe(200);
      expect(res.headers).not.toHaveProperty('x-ratelimit-limit-chat');
    }
  });

  it.skipIf(!hasOriginal).each(['spending', 'diary', 'workouts', 'schedules'])(
    '%s: name, description, inputSchema, 메서드 본문이 원본과 같다',
    (domain) => {
      const original = surface(readFileSync(`${ORIGINAL_SRC}/${domain}/${domain}.tools.ts`, 'utf8'));
      const copy = surface(readFileSync(`${import.meta.dirname}/../src/${domain}/${domain}.tools.ts`, 'utf8'));

      // Imports other than the MCP/AI/auth plumbing the porting rules swap are the same.
      expect(copy.imports).toEqual(original.imports);
      // Schema constants and helpers: identical text; the only ones dropped are those that only outputSchema used.
      for (const [name, text] of copy.consts) {
        expect({ name, text }).toEqual({ name, text: original.consts.get(name) });
      }
      const dropped = [...original.consts.keys()].filter((name) => !copy.consts.has(name));
      expect(dropped).toEqual(OUTPUT_ONLY[domain]);

      expect([...copy.tools.keys()]).toEqual([...original.tools.keys()]);
      for (const [name, tool] of copy.tools) {
        const from = original.tools.get(name)!;
        expect(tool.decorator).toBe('AgentFunction');
        expect(tool.options).toEqual({
          name: from.options.name,
          description: from.options.description,
          inputSchema: from.options.inputSchema,
        });
        expect(tool.method).toBe(from.method);
        expect(tool.params).toEqual([from.params[0], '_ctx: AgentFunctionContext', "@CurrentUser('id') ownerId: string"]);
        expect(from.params.slice(1)).toEqual(['_ctx: McpContext', '@CurrentOwner() owner: Owner']);
        expect(tool.body).toBe(from.body.replaceAll('owner.id', 'ownerId'));
      }
      expect(copy.classDecorators).toEqual(['SkipThrottle({ default: true, chat: true })', 'Injectable()']);
    },
  );
});

/** The schema constants of the original that only an `outputSchema` used: with it dropped, they are dead. */
const OUTPUT_ONLY: Record<string, string[]> = {
  spending: ['storedTransaction'],
  diary: ['storedEntry'],
  workouts: ['storedWorkout'],
  schedules: ['reminderState', 'storedSchedule'],
};

/** Modules whose imports the porting rules replace. */
const SWAPPED = new Set([
  '@nestjs/mcp',
  '@modelcontextprotocol/server',
  '../auth/owner.decorator.js',
  '@nestjs/ai',
  '@nestjs/authentication',
  '@nestjs/throttler',
]);

/** What a `*.tools.ts` file shows the model, read from its syntax tree. */
function surface(source: string) {
  const file = ts.createSourceFile('tools.ts', source, ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  const consts = new Map<string, string>();
  const tools = new Map<
    string,
    { decorator: string; options: Record<string, string>; method: string; params: string[]; body: string }
  >();
  let classDecorators: string[] = [];
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement)) {
      if (!SWAPPED.has((statement.moduleSpecifier as ts.StringLiteral).text)) imports.push(statement.getText());
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        consts.set(declaration.name.getText(), declaration.initializer!.getText());
      }
    } else if (ts.isClassDeclaration(statement)) {
      classDecorators = (ts.getDecorators(statement) ?? []).map((decorator) => decorator.expression.getText());
      for (const member of statement.members) {
        if (!ts.isMethodDeclaration(member)) continue;
        const decorator = (ts.getDecorators(member) ?? [])
          .map((d) => d.expression)
          .filter(ts.isCallExpression)
          .find((call) => ['Tool', 'AgentFunction'].includes(call.expression.getText()));
        if (!decorator) continue;
        const options = Object.fromEntries(
          (decorator.arguments[0] as ts.ObjectLiteralExpression).properties.map((property) => [
            property.name!.getText(),
            (property as ts.PropertyAssignment).initializer.getText(),
          ]),
        );
        tools.set(JSON.parse(options.name.replaceAll("'", '"')), {
          decorator: decorator.expression.getText(),
          options,
          method: `${member.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ? 'async ' : ''}${member.name.getText()}`,
          params: member.parameters.map((parameter) => parameter.getText()),
          body: member.body!.getText(),
        });
      }
    }
  }
  return { imports, consts, tools, classDecorators };
}
