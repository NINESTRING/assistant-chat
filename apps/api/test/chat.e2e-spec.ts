import { existsSync, readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { Logger } from '@nestjs/common';
import { providerError } from '@nestjs/ai/testing';
import { eq, sql } from 'drizzle-orm';
import ts from 'typescript';
import { ConversationsService } from '../src/chat/conversations.service.js';
import { conversations } from '../src/database/chat.schema.js';
import { workouts } from '../src/database/domain.schema.js';
import { DiaryService } from '../src/diary/diary.service.js';
import { formatKst } from '../src/schedules/kst.js';
import { SpendingService } from '../src/spending/spending.service.js';
import { startTestApp, type TestApp } from './support/app.js';

/** The MCP server whose analyze-month prompt the route serves (`assistant-mcp@ff7ce86`): compared where checked out. */
const ORIGINAL_SPENDING_TOOLS = '/Users/ninestring/code/personal/assistant-mcp/src/spending/spending.tools.ts';
const hasOriginal = existsSync(ORIGINAL_SPENDING_TOOLS);

type Chunk = { type: string; [key: string]: any };
type Headers = Record<string, string>;

const UNAVAILABLE = { type: 'error', errorText: '비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.' };

describe.skipIf(!process.env.TEST_DATABASE_URL)('답변 스트리밍 (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(async () => {
    await t.close();
    if (!hasOriginal) {
      console.warn(`[chat.e2e] ${ORIGINAL_SPENDING_TOOLS}가 없어 analyze-month 원본과의 비교를 건너뜀`);
    }
  });

  /** The headers of a new owner, and a conversation of theirs. */
  async function owner(sub: string) {
    const headers = await t.as(sub);
    return { headers, id: await startConversation(headers) };
  }

  async function startConversation(headers: Headers) {
    const res = await t.app.inject({ method: 'POST', url: '/conversations', headers, payload: {} });
    expect(res.statusCode).toBe(201);
    return res.json<{ id: string }>().id;
  }

  async function read(headers: Headers, conversationId: string) {
    const res = await t.app.inject({ method: 'GET', url: `/conversations/${conversationId}`, headers });
    return res.json<{ answeringUntil: string | null; messages: Array<{ role: string; content: unknown }> }>();
  }

  function send(headers: Headers, conversationId: string, text: string, signal?: AbortSignal) {
    return fetch(`${t.baseUrl}/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
  }

  /** The server-sent events of a response, as UI message chunks, read as they arrive. */
  async function* events(response: Response): AsyncGenerator<Chunk> {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const bytes of response.body!) {
      buffer += decoder.decode(bytes, { stream: true });
      let end: number;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const event = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (event.startsWith('data: {')) {
          yield JSON.parse(event.slice('data: '.length));
        }
      }
    }
  }

  async function readAll(response: Response) {
    const chunks: Chunk[] = [];
    for await (const chunk of events(response)) {
      chunks.push(chunk);
    }
    return chunks;
  }

  const textOf = (chunks: Chunk[]) =>
    chunks
      .filter((chunk) => chunk.type === 'text-delta')
      .map((chunk) => chunk.delta)
      .join('');

  it('내 데이터로 답하고 턴을 저장한다', async () => {
    const diary = t.app.get(DiaryService);
    await diary.write('answer-a', { date: '2026-12-01', content: '미용실에서 머리 잘랐다', tags: ['미용실'] });
    // b's entry matches the same search, and the tool must never see it.
    await diary.write('answer-b', { date: '2026-12-02', content: 'b도 미용실에 갔다', tags: ['미용실'] });
    const { headers, id } = await owner('answer-a');
    t.model.reply({ toolCalls: [{ name: 'search-diary', input: { keywords: ['미용실'] } }] }, (call) => {
      const { entries } = call.toolResults[0].output as { entries: unknown[] };
      return `일기 ${entries.length}건을 찾았어요.`;
    });

    const response = await send(headers, id, '미용실 언제 갔지?');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const chunks = await readAll(response);

    const output = chunks.find((chunk) => chunk.type === 'tool-output-available')?.output;
    expect(output).toEqual({ entries: [expect.objectContaining({ content: '미용실에서 머리 잘랐다' })] });
    expect(textOf(chunks)).toBe('일기 1건을 찾았어요.');
    expect(t.model.lastCall?.options.maxOutputTokens).toBe(8000);

    // The stream ended once the turn was saved: it is there, and the conversation is free.
    const saved = await read(headers, id);
    expect(saved.answeringUntil).toBeNull();
    expect(saved.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(saved.messages[0]).toMatchObject({ role: 'user', content: '미용실 언제 갔지?' });

    // A message sent right away is answered, with the turn before it in the history.
    t.model.reply('천만에요.');
    const next = await send(headers, id, '고마워');
    expect(next.status).toBe(200);
    await readAll(next);
    expect(t.model.lastCall?.options.prompt.map((message) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
    ]);
  });

  it('지시문에 오늘 날짜가 들어간다', async () => {
    const { headers, id } = await owner('today');
    t.model.reply('네.');
    const before = formatKst(new Date()).slice(0, 10);
    await readAll(await send(headers, id, '오늘 며칠이야?'));
    const after = formatKst(new Date()).slice(0, 10);

    const instructions = t.model.lastCall?.instructions ?? '';
    // Across midnight in Korea, either day is right.
    expect([before, after].some((day) => instructions.includes(`Today is ${day} (`))).toBe(true);
    expect(instructions).toMatch(/^The user's personal assistant\. /);
    expect(t.model.lastCall?.options.prompt[0]).toEqual({ role: 'system', content: instructions });
  });

  it('모델이 쓰는 대로 스트리밍한다', async () => {
    const { headers, id } = await owner('streaming');
    t.model.reply({ text: '하나 둘 셋 넷 다섯', chunkDelay: 100 });

    const deltas: number[] = [];
    let finishedAt: number | undefined;
    for await (const chunk of events(await send(headers, id, '다섯까지 세어 줘'))) {
      if (chunk.type === 'text-delta') {
        deltas.push(performance.now());
      } else if (chunk.type === 'finish') {
        finishedAt = performance.now();
      }
    }

    expect(deltas).toHaveLength(5);
    expect(finishedAt).toBeDefined();
    // The first words arrived well before the answer finished, each about 100 ms after the one before.
    expect(finishedAt! - deltas[0]).toBeGreaterThan(300);
    expect(deltas[4] - deltas[0]).toBeGreaterThan(300);
  });

  it('클라이언트가 끊으면 모델 호출을 중단한다', async () => {
    const { headers, id } = await owner('hang-up');
    t.model.reply({ text: '아무도 끝까지 읽지 않는 아주 긴 이야기', chunkDelay: 200 });
    const client = new AbortController();

    const response = await send(headers, id, '긴 이야기 해 줘', client.signal);
    for await (const chunk of events(response)) {
      if (chunk.type === 'text-delta') {
        break;
      }
    }
    client.abort(); // the browser tab closes
    await vi.waitFor(() => expect(t.model.lastCall?.options.abortSignal?.aborted).toBe(true));

    // Nothing of the turn was kept, and the conversation takes the next message.
    await vi.waitFor(async () => {
      expect(await read(headers, id)).toMatchObject({ answeringUntil: null, messages: [] });
    });
    t.model.reply('짧게 할게요.');
    expect(textOf(await readAll(await send(headers, id, '그럼 짧게')))).toBe('짧게 할게요.');
  });

  it('대화당 한 번에 한 답변', async () => {
    const { headers, id } = await owner('race');
    // One answer: only one of the messages reaches the model.
    t.model.reply({ text: '첫 답변', delay: 200 });

    // Open the pool's connections first, so no request waits for one: they all race.
    await Promise.all(Array.from({ length: 10 }, () => t.db.execute(sql`select pg_sleep(0.05)`)));
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        t.app.inject({ method: 'POST', url: `/conversations/${id}/messages`, headers, payload: { text: '안녕' } }),
      ),
    );

    expect(responses.map((res) => res.statusCode).sort()).toEqual([200, ...Array(9).fill(409)]);
    expect(responses.find((res) => res.statusCode === 409)?.json()).toMatchObject({
      message: '이 대화에서 아직 답변 중입니다',
    });

    // A claim left behind by a process that died, past its time, is taken over.
    await t.db
      .update(conversations)
      .set({ answeringUntil: new Date(Date.now() - 1_000) })
      .where(eq(conversations.id, id));
    t.model.reply('돌아왔어요.');
    expect(textOf(await readAll(await send(headers, id, '아직 있어?')))).toBe('돌아왔어요.');
  });

  it('예산에 맞는 최신 히스토리를 질문부터 보낸다', async () => {
    // Every search returns these five entries: about 6,400 estimated tokens per turn, so three turns fit in the
    // budget of 20,000, and four don't.
    const diary = t.app.get(DiaryService);
    for (let day = 1; day <= 5; day++) {
      await diary.write('history', { date: `2026-11-0${day}`, content: 'x'.repeat(5000), tags: [] });
    }
    const { headers, id } = await owner('history');
    for (let turn = 1; turn <= 4; turn++) {
      t.model.reply({ toolCalls: [{ name: 'search-diary', input: {} }] }, '찾았어요.');
      await readAll(await send(headers, id, `질문 ${turn}`));
    }
    t.model.reply('끝.');

    await readAll(await send(headers, id, '질문 5'));

    const prompt = t.model.lastCall!.options.prompt;
    // The first turn didn't fit, and the history starts at a question, never at a tool result.
    expect(prompt[1].role).toBe('user');
    const questions = JSON.stringify(prompt.filter((message) => message.role === 'user').map((m) => m.content));
    expect(questions).not.toContain('질문 1');
    expect(questions).toContain('질문 2');
    expect(questions).toContain('질문 4');
    expect(questions).toContain('질문 5');
  });

  it('과부하는 재시도하고, 끝내 실패하면 사용자에게 알린다', async () => {
    const { headers, id } = await owner('overloaded');
    // Overloaded, then answers: retried.
    t.model.reply(providerError(529), '다시 왔어요.');
    expect(textOf(await readAll(await send(headers, id, '여보세요?')))).toBe('다시 왔어요.');

    // A revoked API key: not retried, and the stream says so.
    t.model.reply(providerError(401, { message: 'Invalid API key' }));
    const refused = await send(headers, id, '거기 있어?');
    expect(refused.status).toBe(200);
    expect(await readAll(refused)).toContainEqual(UNAVAILABLE);

    // A stream that breaks after its first words ends with the same error.
    t.model.reply({ text: '일기에 따르면', streamError: providerError(500) });
    const broken = await readAll(await send(headers, id, '일기에 뭐라고 써 있어?'));
    expect(textOf(broken)).toBe('일기에 따르면');
    expect(broken.at(-1)).toEqual(UNAVAILABLE);

    // Only the answered turn was kept.
    const saved = await read(headers, id);
    expect(saved.answeringUntil).toBeNull();
    expect(saved.messages).toHaveLength(2);
  });

  it('시간당 30건을 넘으면 429', async () => {
    const { headers, id } = await owner('throttled');
    t.model.reply(...Array.from({ length: 30 }, () => '네.'));
    for (let i = 0; i < 30; i++) {
      const res = await send(headers, id, `메시지 ${i}`);
      expect(res.status).toBe(200);
      await readAll(res);
    }

    const callsBefore = t.model.calls.length;
    const limited = await send(headers, id, '하나 더');
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after-chat'))).toBeGreaterThan(0);
    await limited.arrayBuffer();
    expect(t.model.calls).toHaveLength(callsBefore);

    // Another owner isn't limited by these messages.
    const other = await owner('not-throttled');
    t.model.reply('안녕하세요.');
    const allowed = await send(other.headers, other.id, '안녕');
    expect(allowed.status).toBe(200);
    expect(textOf(await readAll(allowed))).toBe('안녕하세요.');
  });

  it('Tool이 오류를 던져도 스트림은 끝까지 간다', async () => {
    const { headers, id } = await owner('tool-error');
    t.model.reply({ toolCalls: [{ name: 'update-transaction', input: { id: 999999, memo: 'x' } }] }, (call) =>
      typeof call.toolResults[0]?.output === 'string' ? '찾지 못했어요' : '예상과 다름',
    );

    const response = await send(headers, id, '999999번 거래 메모 바꿔 줘');
    expect(response.status).toBe(200);
    const chunks = await readAll(response);

    // The tool's failure reached the model as its result, and the answer went on.
    expect(t.model.lastCall?.toolResults).toEqual([
      expect.objectContaining({ toolName: 'update-transaction', output: 'There is no transaction 999999' }),
    ]);
    expect(textOf(chunks)).toBe('찾지 못했어요');
    expect(chunks.some((chunk) => chunk.type === 'finish')).toBe(true);
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(false);
    const saved = await read(headers, id);
    expect(saved.answeringUntil).toBeNull();
    expect(saved.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
  });

  it('Tool은 로그인한 사용자로만 실행된다', async () => {
    const spending = t.app.get(SpendingService);
    await spending.import('tools-b', [{ date: '2026-12-01', merchant: '스타벅스 강남점', amount: 4500, category: '카페·간식' }]);
    const [bTransaction] = await spending.search('tools-b', { limit: 10 });
    const { headers, id } = await owner('tools-a');
    t.model.reply(
      { toolCalls: [{ name: 'update-transaction', input: { id: bTransaction.id, memo: '바꿈', amount: 1 } }] },
      { toolCalls: [{ name: 'delete-transaction', input: { id: bTransaction.id } }] },
      { toolCalls: [{ name: 'write-diary', input: { date: '2026-12-08', content: 'a가 쓴 하루', tags: ['하루'] } }] },
      '처리했어요.',
    );

    const chunks = await readAll(await send(headers, id, `${bTransaction.id}번 거래를 고치고 지운 뒤 일기 써 줘`));
    expect(textOf(chunks)).toBe('처리했어요.');

    // b's real transaction is as missing to a as one that doesn't exist.
    const [, afterUpdate, afterDelete, afterWrite] = t.model.calls.slice(-4);
    expect(afterUpdate.toolResults).toEqual([
      expect.objectContaining({ toolName: 'update-transaction', output: `There is no transaction ${bTransaction.id}` }),
    ]);
    expect(afterDelete.toolResults).toEqual([
      expect.objectContaining({ toolName: 'delete-transaction', output: `There is no transaction ${bTransaction.id}` }),
    ]);
    // b's transaction is still there, unchanged.
    expect(await spending.search('tools-b', { limit: 10 })).toEqual([bTransaction]);

    // What the write tool stored is a's, and b doesn't see it.
    expect(afterWrite.toolResults).toEqual([
      expect.objectContaining({ toolName: 'write-diary', output: expect.objectContaining({ content: 'a가 쓴 하루' }) }),
    ]);
    const diary = t.app.get(DiaryService);
    expect(await diary.search('tools-a', { limit: 10 })).toEqual([expect.objectContaining({ content: 'a가 쓴 하루' })]);
    expect(await diary.search('tools-b', { limit: 10 })).toEqual([]);
  });

  it('턴 저장이 실패해도 대화를 풀고, 로그에 내용을 남기지 않는다', async () => {
    const { headers, id } = await owner('save-fails');
    const question = '저장되지-않을-질문-표식';
    t.model.reply('저장되지-않을-답-표식');
    // Saving the turn fails as a database would: an error whose message carries the turn's text, and a SQLSTATE.
    const saveTurn = vi
      .spyOn(t.app.get(ConversationsService), 'saveTurn')
      .mockRejectedValueOnce(Object.assign(new Error(`boom ${question}`), { code: '22P05' }));
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const response = await send(headers, id, question);
      expect(response.status).toBe(200);
      const chunks = await readAll(response);
      expect(chunks.at(-1)).toEqual({ type: 'finish', finishReason: 'stop' });

      // The stream ended after the conversation was freed: nothing kept, and the next message is answered.
      expect(await read(headers, id)).toMatchObject({ answeringUntil: null, messages: [] });
      t.model.reply('다시 할게요.');
      const next = await send(headers, id, '다시');
      expect(next.status).toBe(200);
      expect(textOf(await readAll(next))).toBe('다시 할게요.');

      // The failure was logged by its kind and code only.
      expect(logged).toHaveBeenCalled();
      const lines = JSON.stringify(logged.mock.calls);
      expect(lines).toContain(id);
      expect(lines).toMatch(/\(22P05\)/);
      expect(lines).not.toContain(question);
      expect(lines).not.toContain('저장되지-않을-답-표식');
      expect(saveTurn).toHaveBeenCalledTimes(2);
    } finally {
      logged.mockRestore();
      saveTurn.mockRestore();
    }
  });

  it('Tool의 쿼리가 실패해도 그 값은 로그에 남지 않고 모델은 Internal server error를 읽는다', async () => {
    const { headers, id } = await owner('tool-query-fails');
    const marker = '로그에-남으면-안-되는-Tool-표식';
    // A real failed query, as a copied service's would be: a CHECK violation of a row holding the marker.
    const write = vi.spyOn(t.app.get(DiaryService), 'write').mockImplementationOnce(async () => {
      await t.db.insert(workouts).values({
        ownerId: 'tool-query-fails',
        doneOn: '2026-12-01',
        kind: 'running',
        distanceM: -5,
        durationS: 100,
        memo: marker,
        dedupeKey: 'k',
      });
      throw new Error('unreachable');
    });
    t.model.reply(
      { toolCalls: [{ name: 'write-diary', input: { date: '2026-12-09', content: marker, tags: [] } }] },
      '쓰지 못했어요.',
    );
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const chunks = await readAll(await send(headers, id, '일기 써 줘'));
      expect(textOf(chunks)).toBe('쓰지 못했어요.');

      // What the model read is unchanged: never the error's own message.
      expect(t.model.lastCall?.toolResults).toEqual([
        expect.objectContaining({ toolName: 'write-diary', output: 'Internal server error' }),
      ]);
      expect(logged).toHaveBeenCalled();
      const lines = inspect(logged.mock.calls, { depth: 10 });
      expect(lines).not.toContain(marker);
      expect(lines).toContain('DrizzleQueryError (23514)');
      expect(lines).toContain('write-diary');
    } finally {
      logged.mockRestore();
      write.mockRestore();
    }
  });

  it('답이나 Tool 결과에 NUL이 있어도 턴을 저장한다', async () => {
    const { headers, id } = await owner('nul-answer');
    t.model.reply(
      { toolCalls: [{ name: 'write-diary', input: { date: '2026-12-09', content: 'NUL 테스트 일기', tags: [] } }] },
      // PostgreSQL's jsonb refuses a NUL: unless it is removed, the turn is lost with the write it made.
      '일기를\u0000썼어요.',
    );

    const chunks = await readAll(await send(headers, id, '일기 써 줘'));
    expect(chunks.at(-1)).toEqual({ type: 'finish', finishReason: 'stop' });

    const saved = await read(headers, id);
    expect(saved.answeringUntil).toBeNull();
    expect(saved.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(JSON.stringify(saved.messages[3].content)).toContain('일기를썼어요.');
    expect(JSON.stringify(saved.messages)).not.toContain('\\u0000');
    // The tool ran once: nothing was lost that a message sent again would write again.
    expect(await t.app.get(DiaryService).search('nul-answer', { limit: 10 })).toEqual([
      expect.objectContaining({ content: 'NUL 테스트 일기' }),
    ]);
  });

  describe('메시지 검증', () => {
    let headers: Headers;
    let id: string;

    beforeAll(async () => {
      ({ headers, id } = await owner('validation'));
    });

    it.each([
      [30_000, 200],
      [30_001, 400],
    ])('메시지 %i자는 %i', async (length, status) => {
      if (status === 200) {
        t.model.reply('길다.');
      }
      const callsBefore = t.model.calls.length;
      const res = await send(headers, id, '가'.repeat(length));
      expect(res.status).toBe(status);
      if (status === 200) {
        expect(textOf(await readAll(res))).toBe('길다.');
      } else {
        await res.arrayBuffer();
        expect(t.model.calls).toHaveLength(callsBefore);
      }
    });

    it('공백만 있는 메시지는 400', async () => {
      const callsBefore = t.model.calls.length;
      const res = await send(headers, id, '   \n ');
      expect(res.status).toBe(400);
      await res.arrayBuffer();
      expect(t.model.calls).toHaveLength(callsBefore);
    });

    it('NUL 문자가 든 메시지는 400', async () => {
      const callsBefore = t.model.calls.length;
      const res = await send(headers, id, '안녕\u0000하세요');
      expect(res.status).toBe(400);
      expect(JSON.stringify(await res.json())).toContain('메시지에 사용할 수 없는 문자(NUL)가 들어 있습니다');
      expect(t.model.calls).toHaveLength(callsBefore);
    });

    it('대화 id가 uuid가 아니면 400', async () => {
      const res = await send(headers, 'abc', '안녕');
      expect(res.status).toBe(400);
      await res.arrayBuffer();
    });
  });

  it('다른 주인의 대화에 보내면 404', async () => {
    const a = await owner('owner-of-it');
    const intruder = await t.as('intruder');
    const callsBefore = t.model.calls.length;

    const res = await send(intruder, a.id, '안녕');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ message: '대화를 찾을 수 없습니다' });
    // A conversation that doesn't exist is the same 404.
    const missing = await send(intruder, '00000000-0000-4000-8000-000000000000', '안녕');
    expect(missing.status).toBe(404);
    await missing.arrayBuffer();

    expect(t.model.calls).toHaveLength(callsBefore);
    // The owner's conversation was not claimed, nor written to.
    expect(await read(a.headers, a.id)).toMatchObject({ answeringUntil: null, messages: [] });
  });

  it('토큰이 없으면 401이고 모델을 부르지 않는다', async () => {
    const { id } = await owner('anonymous-target');
    const callsBefore = t.model.calls.length;
    const res = await send({}, id, '안녕');
    expect(res.status).toBe(401);
    await res.arrayBuffer();
    expect(t.model.calls).toHaveLength(callsBefore);
  });

  describe('GET /prompts/analyze-month', () => {
    const analyze = async (query: string, headers?: Headers) =>
      t.app.inject({ method: 'GET', url: `/prompts/analyze-month${query}`, headers: headers ?? (await t.as('prompts')) });

    it('그 달을 분석해 달라는 문장을 준다', async () => {
      const res = await analyze('?month=2026-11');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        text: '2026-11 지출을 분석해 줘. summarize-spending과 compare-months를 호출해서 나온 숫자만 쓰고, 직접 더하거나 추정하지 마. 순서대로: (1) 총지출과 전월 대비 증감, (2) 카테고리별 금액과 비중, (3) 전월보다 가장 많이 늘어난 카테고리 3개와 그 원인이 된 가맹점(search-transactions로 확인), (4) 지출이 큰 가맹점 5곳, (5) 다음 달에 줄일 수 있는 항목 한두 가지. 데이터가 없는 달이면 그렇다고만 말해 줘.',
      });
    });

    it.skipIf(!hasOriginal)('문장은 assistant-mcp의 analyzeMonth가 만드는 것과 같다', async () => {
      const res = await analyze('?month=2027-01');
      expect(res.json<{ text: string }>().text).toBe(originalAnalyzeMonth('2027-01'));
    });

    it.each(['', '?month=2026-13', '?month=2026-1', '?month=abc', '?month=2026-11&month=2026-12'])(
      'month가 없거나 틀리면 400 (%s)',
      async (query) => {
        expect((await analyze(query)).statusCode).toBe(400);
      },
    );

    it('토큰이 없으면 401', async () => {
      expect((await analyze('?month=2026-11', {})).statusCode).toBe(401);
    });
  });
});

/** The text `analyzeMonth({ month })` of assistant-mcp returns: its template literal, with `${month}` filled in. */
function originalAnalyzeMonth(month: string): string {
  const source = readFileSync(ORIGINAL_SPENDING_TOOLS, 'utf8');
  const file = ts.createSourceFile('spending.tools.ts', source, ts.ScriptTarget.Latest, true);
  let template: ts.TemplateExpression | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isMethodDeclaration(node) && node.name.getText() === 'analyzeMonth') {
      const find = (inner: ts.Node) => {
        if (ts.isTemplateExpression(inner)) template ??= inner;
        ts.forEachChild(inner, find);
      };
      find(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (!template) throw new Error('analyzeMonth의 템플릿 문자열을 찾지 못했습니다');
  return (
    template.head.text +
    template.templateSpans
      .map((span) => {
        if (span.expression.getText() !== 'month') throw new Error(`예상 밖의 치환: ${span.expression.getText()}`);
        return month + span.literal.text;
      })
      .join('')
  );
}
