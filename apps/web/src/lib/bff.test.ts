import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_BODY_BYTES, forward, forwardConversation, type BffDeps } from './bff';
import type { Session } from './session';

// 가짜 upstream은 진짜 node:http 서버다. forward가 진짜 fetch로 부르고, 연결이 끊기는 것도 서버 쪽에서 본다.

const APP_URL = 'http://localhost:3001';
const TOKEN = 'at-secret-token-123';
const session: Session = { accessToken: TOKEN, refreshToken: 'rt-secret-token-456', expiresAt: 1_800_000_000 };
const withSession: BffDeps = { getSession: async () => session };
const noSession: BffDeps = { getSession: async () => null };
const CONVERSATION_ID = '3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b';

interface Received {
  method: string;
  url: string;
  headers: IncomingMessage['headers'];
  body: Buffer;
}

interface StreamState {
  finished: boolean;
  closedAt?: number;
  closed: Promise<number>;
}

const received: Received[] = [];
let stream: StreamState | undefined;
let server: Server;
let port = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function trackStream(res: ServerResponse): StreamState {
  let resolveClosed!: (at: number) => void;
  const state: StreamState = { finished: false, closed: new Promise((resolve) => (resolveClosed = resolve)) };
  res.on('close', () => {
    state.closedAt = Date.now();
    resolveClosed(state.closedAt);
  });
  return state;
}

async function handle(req: IncomingMessage, res: ServerResponse, body: Buffer) {
  received.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
  const path = new URL(req.url ?? '/', 'http://upstream').pathname;
  const json = (status: number, value: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
    res.end(JSON.stringify(value));
  };

  switch (path) {
    case '/conflict':
      return json(409, { message: '이미 답하는 중입니다', statusCode: 409 });
    case '/throttled':
      return json(429, { message: 'Too Many Requests', statusCode: 429 }, { 'retry-after-chat': '42' });
    case '/redirect':
      // 앞단이 로그인 화면 따위로 돌려보내는 경우. BFF는 따라가지 않는다.
      res.writeHead(302, { location: '/followed' });
      return res.end();
    case '/followed':
      return json(200, { followed: true });
    case '/unauthorized':
      return json(401, { message: 'Unauthorized', statusCode: 401 });
    case '/no-content':
      res.writeHead(204);
      return res.end();
    case '/leaky':
      // upstream이 실수로 토큰을 헤더에 되돌려 보내고 쿠키를 심으려 해도 브라우저까지 가지 않아야 한다.
      return json(200, { ok: true }, {
        'set-cookie': 'upstream=1; Path=/',
        'x-echo-authorization': String(req.headers.authorization),
      });
    case '/stream': {
      // 청크 사이 200ms. 다 보내기 전에 첫 청크가 도착해야 한다.
      stream = trackStream(res);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      for (const part of ['a', 'b', 'c']) {
        if (res.destroyed) return;
        res.write(`data: {"part":"${part}"}\n\n`);
        await sleep(200);
      }
      stream.finished = true;
      return res.end();
    }
    case '/stream-forever': {
      // 끝나지 않는 스트림: 클라이언트가 끊어야 닫힌다.
      stream = trackStream(res);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      while (!res.destroyed) {
        res.write('data: {"type":"text-delta"}\n\n');
        await sleep(100);
      }
      return;
    }
    default:
      return json(200, { path, query: Object.fromEntries(new URL(req.url ?? '/', 'http://upstream').searchParams) });
  }
}

function listen(): Promise<void> {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => void handle(req, res, Buffer.concat(chunks)));
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve()));
}

function stop(): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    // keep-alive로 남은 연결도 닫는다. 남아 있으면 fetch가 그 연결을 다시 써서 "죽은 upstream"이 되지 않는다.
    server.closeAllConnections();
  });
}

beforeAll(async () => {
  await listen();
  port = (server.address() as AddressInfo).port;
  // env는 처음 읽을 때 검사하고 캐시한다. 포트를 안 뒤, 어느 테스트보다 먼저 넣는다.
  vi.stubEnv('API_URL', `http://127.0.0.1:${port}`);
  vi.stubEnv('APP_URL', APP_URL);
  vi.stubEnv('OIDC_ISSUER', 'https://idp.test/application/o/assistant/');
  vi.stubEnv('OIDC_CLIENT_ID', 'assistant-chat');
  vi.stubEnv('SESSION_SECRET', 'k'.repeat(32));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await stop();
});

afterEach(() => {
  received.length = 0;
  stream = undefined;
  vi.restoreAllMocks();
});

function request(path: string, init: RequestInit & { origin?: string | null } = {}): Request {
  const { origin = APP_URL, headers, ...rest } = init;
  const merged = new Headers(headers);
  if (origin !== null) merged.set('origin', origin);
  return new Request(`${APP_URL}${path}`, { ...rest, headers: merged });
}

function post(path: string, body: unknown, init: RequestInit & { origin?: string | null } = {}): Request {
  return request(path, {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

describe('forward', () => {
  it('세션 없으면 401이고 upstream을 부르지 않는다', async () => {
    const response = await forward(request('/api/conversations'), '/conversations', {}, noSession);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'unauthorized' });
    expect(received).toHaveLength(0);
  });

  it('다른 Origin의 POST는 403', async () => {
    const response = await forward(
      post('/api/conversations', {}, { origin: 'https://evil.test' }),
      '/conversations',
      {},
      withSession,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'forbidden' });
    expect(received).toHaveLength(0);
  });

  it('Origin 없는 POST는 403', async () => {
    const response = await forward(post('/api/conversations', {}, { origin: null }), '/conversations', {}, withSession);
    expect(response.status).toBe(403);
    expect(received).toHaveLength(0);
  });

  it('DELETE도 Origin이 다르면 403', async () => {
    const response = await forward(
      request(`/api/conversations/${CONVERSATION_ID}`, { method: 'DELETE', origin: `${APP_URL}.evil.test` }),
      `/conversations/${CONVERSATION_ID}`,
      {},
      withSession,
    );
    expect(response.status).toBe(403);
    expect(received).toHaveLength(0);
  });

  it('GET은 Origin 없이 통과', async () => {
    const response = await forward(request('/api/conversations', { origin: null }), '/conversations', {}, withSession);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ path: '/conversations', query: {} });
    expect(received[0].headers.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('메서드, JSON 본문 바이트, 쿼리를 넘기고 브라우저의 Cookie·Authorization은 넘기지 않는다', async () => {
    const body = '{"text":"안녕하세요"}';
    const response = await forward(
      post('/api/x?month=2026-11&a=%ED%95%9C', body, {
        headers: { 'content-type': 'text/plain', cookie: 'ac_session=sealed', authorization: 'Bearer browser' },
      }),
      '/echo',
      {},
      withSession,
    );
    expect(response.status).toBe(200);
    const [call] = received;
    expect(call.method).toBe('POST');
    expect(call.url).toBe('/echo?month=2026-11&a=%ED%95%9C');
    expect(call.body.toString('utf8')).toBe(body);
    expect(call.headers['content-type']).toBe('application/json');
    expect(call.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(call.headers.cookie).toBeUndefined();
    expect(call.headers.origin).toBeUndefined();
  });

  it('본문이 없는 DELETE는 본문 없이 넘기고 204를 본문 없이 돌려준다', async () => {
    const response = await forward(request('/api/x', { method: 'DELETE' }), '/no-content', {}, withSession);
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
    expect(received[0].method).toBe('DELETE');
    expect(received[0].body).toHaveLength(0);
    expect(received[0].headers['content-type']).toBeUndefined();
  });

  it(`본문이 ${MAX_BODY_BYTES}바이트(200 KB)면 넘기고, 1바이트 더 크면 upstream을 부르지 않고 413`, async () => {
    expect(MAX_BODY_BYTES).toBe(200 * 1024);
    // 한글 3만 자(UTF-8 9만 바이트)는 넉넉히 들어간다.
    const korean = JSON.stringify({ text: '가'.repeat(30_000) });
    expect((await forward(post('/api/x', korean), '/echo', {}, withSession)).status).toBe(200);

    const atLimit = 'a'.repeat(MAX_BODY_BYTES);
    expect((await forward(post('/api/x', atLimit), '/echo', {}, withSession)).status).toBe(200);
    expect(received[1].body).toHaveLength(MAX_BODY_BYTES);

    const over = await forward(post('/api/x', atLimit + 'a'), '/echo', {}, withSession);
    expect(over.status).toBe(413);
    expect(await over.json()).toEqual({ error: 'payload_too_large' });
    expect(received).toHaveLength(2);
  });

  it('Content-Length 없이 청크로 보낸 본문도 실제 바이트를 세어 413', async () => {
    const chunks = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 5; i++) controller.enqueue(new Uint8Array(MAX_BODY_BYTES / 4));
        controller.close();
      },
    });
    const req = request('/api/x', {
      method: 'POST',
      body: chunks,
      headers: { 'content-type': 'application/json' },
      duplex: 'half',
    } as RequestInit);
    const response = await forward(req, '/echo', {}, withSession);
    expect(response.status).toBe(413);
    expect(received).toHaveLength(0);
  });

  it('409와 본문을 그대로 돌려준다', async () => {
    const response = await forward(post('/api/x', { text: '안녕' }), '/conflict', {}, withSession);
    expect(response.status).toBe(409);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await response.json()).toEqual({ message: '이미 답하는 중입니다', statusCode: 409 });
  });

  it('스트림 경로에서도 409와 본문을 그대로 돌려준다', async () => {
    const response = await forward(post('/api/x', { text: '안녕' }), '/conflict', { stream: true }, withSession);
    expect(response.status).toBe(409);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ message: '이미 답하는 중입니다', statusCode: 409 });
  });

  it('429의 Retry-After-chat을 보존한다', async () => {
    const response = await forward(post('/api/x', { text: '안녕' }), '/throttled', { stream: true }, withSession);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after-chat')).toBe('42');
    expect(await response.json()).toEqual({ message: 'Too Many Requests', statusCode: 429 });
  });

  it('upstream의 401은 401 {"error":"unauthorized"}로 바꾼다', async () => {
    const response = await forward(request('/api/x'), '/unauthorized', {}, withSession);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'unauthorized' });
  });

  it('upstream의 401 본문이 다른 곳에 복제(tee)되어 있어도 멈추지 않고 401', async () => {
    // `next start`의 fetch처럼 응답 본문의 다른 갈래를 누가 들고 있다. 한 갈래만 cancel()하면 영영 끝나지 않는다.
    const [branch, held] = new Response(JSON.stringify({ statusCode: 401 })).body!.tee();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(branch, { status: 401 }));
    const timeout = sleep(1000).then(() => 'timeout' as const);
    const result = await Promise.race([forward(request('/api/x'), '/unauthorized', {}, withSession), timeout]);
    expect(result).not.toBe('timeout');
    expect((result as Response).status).toBe(401);
    await held.cancel();
  });

  it('upstream의 3xx는 따라가지 않고 502 {"error":"unreachable"}', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const options of [{}, { stream: true }]) {
      const response = await forward(post('/api/x', { text: '안녕' }), '/redirect', options, withSession);
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: 'unreachable' });
    }
    expect(received.map((call) => call.url)).toEqual(['/redirect', '/redirect']);
    expect(log.mock.calls).toEqual([
      ['API 호출 실패', 'HTTP 302'],
      ['API 호출 실패', 'HTTP 302'],
    ]);
  });

  it('upstream이 죽어 있으면 502', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await stop();
    try {
      const response = await forward(request('/api/conversations'), '/conversations', {}, withSession);
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: 'unreachable' });
      // 기록은 오류 종류만: 주소나 토큰은 남기지 않는다.
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
      expect(JSON.stringify(log.mock.calls)).not.toContain(String(port));
    } finally {
      await listen();
    }
  });

  it('토큰이 응답 헤더와 본문에 없다', async () => {
    const response = await forward(request('/api/x'), '/leaky', {}, withSession);
    expect(response.status).toBe(200);
    expect(received[0].headers.authorization).toBe(`Bearer ${TOKEN}`);
    const headers = [...response.headers].map(([name, value]) => `${name}: ${value}`).join('\n');
    expect(headers).not.toContain(TOKEN);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('x-echo-authorization')).toBeNull();
    expect(await response.text()).not.toContain(TOKEN);

    const failed = await forward(request('/api/x'), '/unauthorized', {}, withSession);
    expect([...failed.headers].join('\n') + (await failed.text())).not.toContain(TOKEN);
  });
});

describe('forward: Cache-Control', () => {
  it('BFF가 돌려주는 모든 응답(성공, 오류, 본문 없음)에 no-store', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const responses: [string, Response][] = [
      ['401 세션 없음', await forward(request('/api/x'), '/echo', {}, noSession)],
      ['403', await forward(post('/api/x', {}, { origin: 'https://evil.test' }), '/echo', {}, withSession)],
      ['413', await forward(post('/api/x', 'a'.repeat(MAX_BODY_BYTES + 1)), '/echo', {}, withSession)],
      ['404 uuid 아님', await forwardConversation(request('/api/x'), Promise.resolve({ id: 'x' }), '', {}, withSession)],
      ['200', await forward(request('/api/x'), '/echo', {}, withSession)],
      ['204', await forward(request('/api/x', { method: 'DELETE' }), '/no-content', {}, withSession)],
      ['409', await forward(post('/api/x', { text: '안녕' }), '/conflict', {}, withSession)],
      ['429 스트림', await forward(post('/api/x', { text: '안녕' }), '/throttled', { stream: true }, withSession)],
      ['upstream 401', await forward(request('/api/x'), '/unauthorized', {}, withSession)],
      ['3xx', await forward(request('/api/x'), '/redirect', {}, withSession)],
    ];
    for (const [label, response] of responses) {
      expect(response.headers.get('cache-control'), label).toBe('no-store');
      await response.body?.cancel();
    }
  });

  it('upstream이 죽어 있어도 502에 no-store', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await stop();
    try {
      const response = await forward(request('/api/conversations'), '/conversations', {}, withSession);
      expect(response.status).toBe(502);
      expect(response.headers.get('cache-control')).toBe('no-store');
    } finally {
      await listen();
    }
  });
});

describe('forward: 스트림', () => {
  it('스트림: 첫 청크가 upstream이 끝나기 전에 도착한다', async () => {
    const started = Date.now();
    const response = await forward(post('/api/x', { text: '안녕' }), '/stream', { stream: true }, withSession);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    // no-transform이 남아 있어야 Next의 압축이 이 응답을 건너뛴다. no-store는 압축·버퍼링과 상관없다.
    expect(response.headers.get('cache-control')).toBe('no-cache, no-store, no-transform');
    expect(response.headers.get('x-accel-buffering')).toBe('no');

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    const first = await reader.read();
    const firstAt = Date.now() - started;
    expect(stream!.finished).toBe(false);
    expect(decoder.decode(first.value)).toBe('data: {"part":"a"}\n\n');
    expect(firstAt).toBeLessThan(200);

    let rest = '';
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) rest += decoder.decode(chunk.value);
    expect(rest).toBe('data: {"part":"b"}\n\ndata: {"part":"c"}\n\n');
    expect(Date.now() - started).toBeGreaterThanOrEqual(400);
  });

  it('스트림: 클라이언트가 끊으면 upstream 요청도 끊긴다', async () => {
    const browser = new AbortController();
    const response = await forward(
      post('/api/x', { text: '안녕' }, { signal: browser.signal }),
      '/stream-forever',
      { stream: true },
      withSession,
    );
    const reader = response.body!.getReader();
    await reader.read();
    expect(stream!.closedAt).toBeUndefined();

    const abortedAt = Date.now();
    browser.abort();
    const closedAt = await Promise.race([stream!.closed, sleep(1000).then(() => Number.NaN)]);
    expect(closedAt - abortedAt).toBeLessThan(1000);
    await reader.cancel().catch(() => {});
  });

  it('스트림: 응답 본문을 취소해도 upstream 요청이 끊긴다', async () => {
    const response = await forward(post('/api/x', { text: '안녕' }), '/stream-forever', { stream: true }, withSession);
    const reader = response.body!.getReader();
    await reader.read();

    const cancelledAt = Date.now();
    await reader.cancel();
    const closedAt = await Promise.race([stream!.closed, sleep(1000).then(() => Number.NaN)]);
    expect(closedAt - cancelledAt).toBeLessThan(1000);
  });
});

describe('forwardConversation', () => {
  const params = (id: string) => Promise.resolve({ id });

  it('uuid가 아니면 API를 부르지 않고 404', async () => {
    for (const id of ['not-a-uuid', '../prompts', `${CONVERSATION_ID}x`, '3f2b8c1e9a4d4e6f8b2a1c3d5e7f9a0b', '']) {
      const response = await forwardConversation(request('/api/conversations/x'), params(id), '', {}, withSession);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'not_found' });
    }
    expect(received).toHaveLength(0);
  });

  it('대소문자 uuid는 /conversations/:id(+접미어)로 넘긴다', async () => {
    const upper = CONVERSATION_ID.toUpperCase();
    expect((await forwardConversation(request('/api/x'), params(upper), '', {}, withSession)).status).toBe(200);
    await forwardConversation(post('/api/x', { text: '안녕' }), params(CONVERSATION_ID), '/messages', {}, withSession);
    expect(received.map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET /conversations/${upper}`,
      `POST /conversations/${CONVERSATION_ID}/messages`,
    ]);
  });
});
