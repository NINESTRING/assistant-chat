import { providerError } from '@nestjs/ai/testing';
import { and, eq } from 'drizzle-orm';
import { INTERRUPTED_NOTE } from '../src/chat/turn-log.js';
import { schedules } from '../src/database/domain.schema.js';
import { formatKst } from '../src/schedules/kst.js';
import { startTestApp, type TestApp } from './support/app.js';

type Chunk = { type: string; [key: string]: any };
type Headers = Record<string, string>;
type Saved = { answeringUntil: string | null; messages: Array<{ role: string; content: any }> };

describe.skipIf(!process.env.TEST_DATABASE_URL)('끊긴 턴의 Tool 기록 (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  async function owner(sub: string) {
    const headers = await t.as(sub);
    const res = await t.app.inject({ method: 'POST', url: '/conversations', headers, payload: {} });
    expect(res.statusCode).toBe(201);
    return { headers, id: res.json<{ id: string }>().id };
  }

  async function read(headers: Headers, conversationId: string) {
    const res = await t.app.inject({ method: 'GET', url: `/conversations/${conversationId}`, headers });
    return res.json<Saved>();
  }

  /** The conversation once its answer has let go of it: polled, for at most 5 seconds. */
  async function released(headers: Headers, conversationId: string) {
    let saved: Saved | undefined;
    await vi.waitFor(
      async () => {
        saved = await read(headers, conversationId);
        expect(saved.answeringUntil).toBeNull();
      },
      { timeout: 5_000, interval: 50 },
    );
    return saved!;
  }

  function send(headers: Headers, conversationId: string, text: string, signal?: AbortSignal) {
    return fetch(`${t.baseUrl}/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
  }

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

  /** Tomorrow at 14:00, Korea time, as the tools take it. */
  const tomorrowAt2 = () => `${formatKst(new Date(Date.now() + 24 * 3600_000)).slice(0, 10)}T14:00`;

  const schedulesOf = (sub: string) =>
    t.db
      .select()
      .from(schedules)
      .where(and(eq(schedules.ownerId, sub), eq(schedules.title, '치과')));

  const QUESTION = '내일 오후 2시에 치과 예약 넣어 줘';

  /** Has the model store an appointment, then hangs up while it writes its slow answer. */
  async function interruptAfterAddSchedule(sub: string) {
    const { headers, id } = await owner(sub);
    t.model.reply(
      { toolCalls: [{ id: 'call-add', name: 'add-schedule', input: { title: '치과', startsAt: tomorrowAt2() } }] },
      { text: '내일 오후 두 시에 치과 예약을 등록했어요. 하루 전과 한 시간 전에 텔레그램으로 알려 드릴게요.', chunkDelay: 200 },
    );
    const callsBefore = t.model.calls.length;
    const client = new AbortController();

    const response = await send(headers, id, QUESTION, client.signal);
    expect(response.status).toBe(200);
    let output: unknown;
    for await (const chunk of events(response)) {
      if (chunk.type === 'tool-output-available') {
        output = chunk.output;
        break;
      }
    }
    expect(output).toMatchObject({ title: '치과' });
    client.abort(); // the user stops the answer
    // The slow answer was asked for, and used up: it can't answer a later test's message.
    await vi.waitFor(() => expect(t.model.calls.length).toBe(callsBefore + 2));
    return { headers, id };
  }

  it('쓰기 Tool이 끝난 뒤 클라이언트가 끊으면 그 기록이 대화에 남는다', async () => {
    const { headers, id } = await interruptAfterAddSchedule('interrupted-kept');

    const saved = await released(headers, id);
    expect(saved.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(saved.messages[0]).toMatchObject({ role: 'user', content: QUESTION });
    expect(saved.messages[1]).toMatchObject({
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: 'call-add', toolName: 'add-schedule', input: { title: '치과' } }],
    });
    expect(saved.messages[2]).toMatchObject({
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: 'call-add',
          toolName: 'add-schedule',
          output: { type: 'json', value: expect.objectContaining({ title: '치과' }) },
        },
      ],
    });
    expect(saved.messages[3]).toMatchObject({ role: 'assistant', content: INTERRUPTED_NOTE });
    expect(await schedulesOf('interrupted-kept')).toHaveLength(1);
  });

  it('다시 보내면 모델이 앞서 실행된 호출을 본다', async () => {
    const { headers, id } = await interruptAfterAddSchedule('interrupted-resent');
    await released(headers, id);
    t.model.reply('이미 등록했어요.');

    const again = await send(headers, id, QUESTION);
    expect(again.status).toBe(200);
    expect(textOf(await readAll(again))).toBe('이미 등록했어요.');

    const prompt = t.model.lastCall!.options.prompt;
    expect(prompt.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool', 'assistant', 'user']);
    expect(prompt[2].content).toEqual([
      expect.objectContaining({ type: 'tool-call', toolCallId: 'call-add', toolName: 'add-schedule' }),
    ]);
    expect(prompt[3].content).toEqual([
      expect.objectContaining({
        type: 'tool-result',
        toolCallId: 'call-add',
        output: expect.objectContaining({ type: 'json', value: expect.objectContaining({ title: '치과' }) }),
      }),
    ]);
    expect(JSON.stringify(prompt[4].content)).toContain(INTERRUPTED_NOTE);
    expect(await schedulesOf('interrupted-resent')).toHaveLength(1);
  });

  it('모델이 실패해도 실행된 Tool 기록은 남는다', async () => {
    const { headers, id } = await owner('interrupted-model-fails');
    t.model.reply(
      { toolCalls: [{ id: 'call-diary', name: 'write-diary', input: { date: '2026-12-08', content: '치과 다녀옴', tags: [] } }] },
      providerError(401, { message: 'Invalid API key' }),
    );

    const chunks = await readAll(await send(headers, id, '오늘 치과 다녀왔어'));
    expect(chunks.some((chunk) => chunk.type === 'error')).toBe(true);

    const saved = await released(headers, id);
    expect(saved.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(saved.messages[1].content).toEqual([
      expect.objectContaining({ type: 'tool-call', toolCallId: 'call-diary', toolName: 'write-diary' }),
    ]);
    expect(saved.messages[2].content).toEqual([
      expect.objectContaining({
        type: 'tool-result',
        toolCallId: 'call-diary',
        output: { type: 'json', value: expect.objectContaining({ content: '치과 다녀옴' }) },
      }),
    ]);
    expect(saved.messages[3]).toMatchObject({ role: 'assistant', content: INTERRUPTED_NOTE });
  });

  it('실패한 Tool은 모델이 읽은 오류 문구로 남는다', async () => {
    const { headers, id } = await owner('interrupted-tool-failed');
    t.model.reply(
      { toolCalls: [{ id: 'call-update', name: 'update-transaction', input: { id: 999999, memo: 'x' } }] },
      providerError(401),
    );

    await readAll(await send(headers, id, '999999번 거래 메모 바꿔 줘'));

    const saved = await released(headers, id);
    expect(saved.messages[2].content).toEqual([
      expect.objectContaining({
        type: 'tool-result',
        toolCallId: 'call-update',
        output: { type: 'error-text', value: 'There is no transaction 999999' },
      }),
    ]);
  });

  it('Tool이 하나도 돌지 않고 끊기면 아무것도 저장하지 않는다', async () => {
    const { headers, id } = await owner('interrupted-no-tools');
    t.model.reply({ text: '아무도 끝까지 읽지 않는 아주 긴 이야기', chunkDelay: 200 });
    const client = new AbortController();

    const response = await send(headers, id, '긴 이야기 해 줘', client.signal);
    for await (const chunk of events(response)) {
      if (chunk.type === 'text-delta') {
        break;
      }
    }
    client.abort();

    expect(await released(headers, id)).toMatchObject({ answeringUntil: null, messages: [] });
  });

  it('성공한 턴에는 안내 문구가 없다', async () => {
    const { headers, id } = await owner('interrupted-none');
    t.model.reply(
      { toolCalls: [{ name: 'add-schedule', input: { title: '치과', startsAt: tomorrowAt2() } }] },
      '등록했어요.',
    );

    const chunks = await readAll(await send(headers, id, QUESTION));
    expect(textOf(chunks)).toBe('등록했어요.');

    const saved = await released(headers, id);
    expect(saved.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    expect(JSON.stringify(saved.messages)).not.toContain(INTERRUPTED_NOTE);
  });
});
