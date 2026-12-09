// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { StoredMessage } from '@/lib/api-types';
import { ChatProvider, useChatPanel, type ChatPanelState } from './chat-context';
import { ChatPanel } from './chat-panel';
import { deferred, detail, sse, textChunks, expectRefreshedOnce } from './chat-test-stream';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

interface Call {
  url: string;
  method: string;
  body: unknown;
  signal?: AbortSignal | null;
}

let calls: Call[];
let respond: (call: Call) => Response | Promise<Response>;
let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  calls = [];
  respond = () => new Response(null, { status: 500 });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = {
        url: String(input),
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        signal: init?.signal,
      };
      calls.push(call);
      return respond(call);
    }),
  );
  // React의 act 경고와 그 밖의 콘솔 오류가 나면 테스트가 실패한다.
  consoleError = vi.spyOn(console, 'error');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockRestore();
});

// 테스트가 패널 상태를 읽고 부르는 손잡이. 렌더 중에 바깥 변수를 바꾸지 않도록 이펙트에서 채운다.
const handle: { current?: ChatPanelState } = {};
function Capture() {
  const state = useChatPanel();
  useEffect(() => {
    handle.current = state;
  });
  return null;
}
const panel = {
  get conversationId() {
    return handle.current!.conversationId;
  },
  openConversation: (id: string) => handle.current!.openConversation(id),
  startWith: (text: string) => handle.current!.startWith(text),
};

function renderPanel({ strict = false } = {}) {
  const tree = (
    <ChatProvider>
      <Capture />
      <ChatPanel />
    </ChatProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

/** 대화 c1을 연다(빈 기록). */
async function openC1(messages: StoredMessage[] = []) {
  const previous = respond;
  respond = (call) => (call.method === 'GET' && call.url === '/api/conversations/c1' ? Response.json(detail('c1', messages)) : previous(call));
  renderPanel();
  act(() => panel.openConversation('c1'));
  return screen.findByRole('textbox', { name: '메시지' });
}

const messagePosts = () => calls.filter((call) => call.method === 'POST' && call.url.endsWith('/messages'));

test('Tool이 도는 동안 문구 한 줄을 보인다', async () => {
  const gate = deferred();
  respond = (call) => {
    if (call.url === '/api/conversations/c1') return Response.json(detail('c1'));
    return sse(async (write) => {
      write({ type: 'start' });
      write({ type: 'start-step' });
      write({ type: 'tool-input-available', toolCallId: 'call-1', toolName: 'list-schedules', input: {} });
      await gate.promise;
      write({ type: 'tool-output-available', toolCallId: 'call-1', output: { schedules: [] } });
      write({ type: 'finish-step' });
      write({ type: 'start-step' });
      textChunks('(fake) 일정 0건').forEach(write);
      write({ type: 'finish-step' });
      write({ type: 'finish', finishReason: 'stop' });
    });
  };
  const box = await openC1();
  await userEvent.type(box, '일정 알려 줘{Enter}');

  expect(await screen.findByText('일정 조회 중')).toBeTruthy();
  expect(messagePosts()).toHaveLength(1);
  expect(messagePosts()[0].url).toBe('/api/conversations/c1/messages');
  expect(messagePosts()[0].body).toEqual({ text: '일정 알려 줘' });

  await act(async () => gate.resolve());
  expect(await screen.findByText('(fake) 일정 0건')).toBeTruthy();
  expect(screen.getByText('일정 조회 완료')).toBeTruthy();
  expect(screen.queryByText('일정 조회 중')).toBeNull();
  await expectRefreshedOnce(refresh);
  // Tool 입력·출력은 그리지 않는다.
  expect(screen.queryByText(/schedules/)).toBeNull();
});

test('답변 중에는 입력이 막히고 중단이 보인다', async () => {
  const gate = deferred();
  respond = (call) => {
    if (call.url === '/api/conversations/c1') return Response.json(detail('c1'));
    return sse(async (write) => {
      write({ type: 'start' });
      write({ type: 'text-start', id: 't1' });
      write({ type: 'text-delta', id: 't1', delta: '쓰는 중인 답' });
      await gate.promise;
    });
  };
  const box = await openC1();
  await userEvent.type(box, '안녕{Enter}');

  expect(await screen.findByText('쓰는 중인 답')).toBeTruthy();
  expect((box as HTMLTextAreaElement).disabled).toBe(true);
  expect(screen.queryByRole('button', { name: '보내기' })).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: '중단' }));
  await waitFor(() => expect((box as HTMLTextAreaElement).disabled).toBe(false));
  expect(messagePosts()[0].signal?.aborted).toBe(true);
  expect(screen.getByText('쓰는 중인 답')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '중단' })).toBeNull();
  await expectRefreshedOnce(refresh);
  gate.resolve();
});

test('오류 뒤에도 refresh를 부른다', async () => {
  respond = (call) =>
    call.url === '/api/conversations/c1'
      ? Response.json(detail('c1'))
      : Response.json({ error: 'secret' }, { status: 409 });
  const box = await openC1();
  await userEvent.type(box, '다시 보낼 글{Enter}');

  expect((await screen.findByRole('alert')).textContent).toBe('이미 답변을 쓰고 있습니다. 끝난 뒤에 다시 보내 주세요.');
  await expectRefreshedOnce(refresh);
  // 서버가 거절한(4xx) 질문은 저장되지 않았다: 목록에서 빼고 입력란으로 돌려준다.
  expect((box as HTMLTextAreaElement).value).toBe('다시 보낼 글');
  expect(screen.queryByText('다시 보낼 글', { selector: 'p' })).toBeNull(); // 말풍선이 없다
  expect(screen.queryByText('secret')).toBeNull();
});

test('서버가 받았을 수 있는 실패(5xx, 네트워크)는 질문을 목록에 남기고 입력란으로 돌려주지 않는다', async () => {
  for (const fail of [
    () => Response.json({ error: 'unreachable' }, { status: 502 }),
    () => {
      throw new TypeError('Failed to fetch');
    },
  ]) {
    respond = (call) => (call.url === '/api/conversations/c1' ? Response.json(detail('c1')) : fail());
    const box = await openC1();
    await userEvent.type(box, '일정 넣어 줘{Enter}');

    expect((await screen.findByRole('alert')).textContent).toBe(
      '문제가 생겼습니다. 요청이 이미 처리됐을 수 있으니, 다시 보내기 전에 결과를 확인해 주세요.',
    );
    await expectRefreshedOnce(refresh);
    expect(screen.getByText('일정 넣어 줘', { selector: 'p' })).toBeTruthy(); // 말풍선이 남는다
    expect((box as HTMLTextAreaElement).value).toBe('');
    cleanup();
    refresh.mockReset();
    calls = [];
  }
});

test('401이면 다시 로그인 링크를 보이고, 쓴 글을 지우거나 다른 곳으로 보내지 않는다', async () => {
  respond = (call) =>
    call.url === '/api/conversations/c1' ? Response.json(detail('c1')) : Response.json({ error: 'unauthorized' }, { status: 401 });
  const box = await openC1();
  await userEvent.type(box, '로그인 끝난 뒤의 글{Enter}');

  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('로그인이 끝났습니다. 다시 로그인해 주세요.');
  const link = screen.getByRole('link', { name: '다시 로그인' });
  expect(link.getAttribute('href')).toBe('/auth/login');
  expect(alert.contains(link)).toBe(true);
  await expectRefreshedOnce(refresh);
  // 거절된 질문은 입력란으로 돌아온다(자동으로 로그인 화면으로 가지 않는다).
  expect((box as HTMLTextAreaElement).value).toBe('로그인 끝난 뒤의 글');
});

test('401이 아닌 오류에는 다시 로그인 링크가 없다', async () => {
  respond = (call) => (call.url === '/api/conversations/c1' ? Response.json(detail('c1')) : new Response(null, { status: 502 }));
  const box = await openC1();
  await userEvent.type(box, '안녕{Enter}');
  await screen.findByRole('alert');
  expect(screen.queryByRole('link', { name: '다시 로그인' })).toBeNull();
  await expectRefreshedOnce(refresh);
});

test('스트림 안의 오류 문구는 서버가 준 그대로 보이고 refresh를 부른다', async () => {
  respond = (call) =>
    call.url === '/api/conversations/c1'
      ? Response.json(detail('c1'))
      : sse((write) => {
          write({ type: 'start' });
          textChunks('앞부분').forEach(write);
          write({ type: 'error', errorText: '비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.' });
        });
  const box = await openC1();
  await userEvent.type(box, '안녕{Enter}');

  expect((await screen.findByRole('alert')).textContent).toBe('비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.');
  expect(screen.getByText('앞부분')).toBeTruthy();
  expect(screen.getByText('안녕')).toBeTruthy();
  await expectRefreshedOnce(refresh);
});

test('429는 한국 시각으로 다시 보낼 수 있는 때를 알린다', async () => {
  respond = (call) =>
    call.url === '/api/conversations/c1'
      ? Response.json(detail('c1'))
      : new Response(null, { status: 429, headers: { 'Retry-After-chat': '60' } });
  const box = await openC1();
  await userEvent.type(box, '안녕{Enter}');
  expect((await screen.findByRole('alert')).textContent).toMatch(/^한 시간에 보낼 수 있는 메시지를 다 썼습니다\. \d\d:\d\d 이후에/);
  await expectRefreshedOnce(refresh);
});

test('새 대화는 첫 전송 때 만들고 그 id로 보낸다(Strict Mode에서도 한 번만)', async () => {
  const title = '가'.repeat(39) + '😀' + '나머지';
  respond = (call) => {
    if (call.url === '/api/conversations' && call.method === 'POST') return Response.json({ id: 'new-1', title: 'x' });
    return sse((write) => {
      write({ type: 'start' });
      textChunks('(fake) 답').forEach(write);
      write({ type: 'finish', finishReason: 'stop' });
    });
  };
  renderPanel({ strict: true });
  act(() => panel.startWith(`  ${title}  `));

  expect(await screen.findByText('(fake) 답')).toBeTruthy();
  const creates = calls.filter((call) => call.url === '/api/conversations');
  expect(creates).toEqual([expect.objectContaining({ method: 'POST', body: { title: '가'.repeat(39) + '😀' } })]);
  expect(messagePosts()).toHaveLength(1);
  expect(messagePosts()[0]).toMatchObject({ url: '/api/conversations/new-1/messages', body: { text: title } });
  expect(panel.conversationId).toBe('new-1');
  await expectRefreshedOnce(refresh);
  expect(messagePosts()).toHaveLength(1);
});

test('대화를 만들지 못하면 오류를 보이고 쓴 글을 남긴다', async () => {
  respond = () => Response.json({ error: 'unreachable' }, { status: 502 });
  renderPanel();
  const box = await screen.findByRole('textbox', { name: '메시지' });
  await userEvent.type(box, '첫 질문{Enter}');

  expect((await screen.findByRole('alert')).textContent).toBe('문제가 생겼습니다. 잠시 뒤에 다시 시도해 주세요.');
  expect((box as HTMLTextAreaElement).value).toBe('첫 질문');
  expect(messagePosts()).toHaveLength(0);
  expect(panel.conversationId).toBeNull();
});

test('대화 만들기가 바로 실패해도 다시 그리기 전에 다른 대화로 바꿀 수 있다', async () => {
  respond = (call) => {
    if (call.url === '/api/conversations' && call.method === 'POST') throw new TypeError('Failed to fetch');
    if (call.url === '/api/conversations/c2') return Response.json(detail('c2'));
    return new Response(null, { status: 500 });
  };
  renderPanel();
  const box = await screen.findByRole('textbox', { name: '메시지' });
  await userEvent.type(box, '첫 질문');
  await act(async () => {
    fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
    // send()가 끝날 때까지(대화 만들기 실패, finally) 기다린다. act 안이라 React는 아직 다시 그리지 않았다: busy를 끄는
    // 이펙트도 아직 돌지 않았다.
    await new Promise((resolve) => setTimeout(resolve, 0));
    panel.openConversation('c2');
  });
  expect(panel.conversationId).toBe('c2');
  expect(screen.queryByText('답변이 끝난 뒤에 다른 대화를 열 수 있습니다.')).toBeNull();
  expect(await screen.findByRole('textbox', { name: '메시지' })).toBeTruthy();
  expect(calls.some((call) => call.url === '/api/conversations/c2')).toBe(true);
});

test('한글 조합 중의 Enter와 Shift+Enter는 보내지 않는다', async () => {
  renderPanel();
  const box = await screen.findByRole('textbox', { name: '메시지' });
  await userEvent.type(box, '안녕');
  fireEvent.keyDown(box, { key: 'Enter', code: 'Enter', isComposing: true });
  fireEvent.keyDown(box, { key: 'Enter', code: 'Enter', keyCode: 229 });
  await userEvent.type(box, '{Shift>}{Enter}{/Shift}');
  expect(calls).toHaveLength(0);
  expect((box as HTMLTextAreaElement).value).toBe('안녕\n');
  expect((box as HTMLTextAreaElement).maxLength).toBe(30000);
});

test('지난 대화를 불러와 보이고, 텍스트 없이 끝난 답에는 안내를 보인다', async () => {
  const at = '2026-12-09T00:00:00.000Z';
  await openC1([
    { role: 'user', content: '첫 줄\n둘째 줄', createdAt: at },
    { role: 'assistant', content: [{ type: 'text', text: '답 1\n답 2' }], createdAt: at },
    { role: 'user', content: '일정 정리해 줘', createdAt: at },
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: 'a', toolName: 'list-schedules', input: {} }],
      createdAt: at,
    },
    {
      role: 'tool',
      content: [{ type: 'tool-result', toolCallId: 'a', toolName: 'list-schedules', output: { type: 'json', value: {} } }],
      createdAt: at,
    },
  ]);
  // 줄바꿈은 그대로 둔다(텍스트로만 그린다).
  expect(screen.getByText((_, node) => node?.textContent === '답 1\n답 2' && node.tagName === 'P')).toBeTruthy();
  expect(screen.getByText('일정 조회 완료')).toBeTruthy();
  expect(screen.getByText('답변이 끝까지 작성되지 않았습니다.')).toBeTruthy();
  expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(0);
});

test('끊긴 답변은 표시로 보인다', async () => {
  const at = '2026-12-09T00:00:00.000Z';
  await openC1([
    { role: 'user', content: '치과 일정 넣어 줘', createdAt: at },
    { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'a', toolName: 'add-schedule', input: {} }], createdAt: at },
    {
      role: 'tool',
      content: [{ type: 'tool-result', toolCallId: 'a', toolName: 'add-schedule', output: { type: 'json', value: {} } }],
      createdAt: at,
    },
    { role: 'assistant', content: '(이 답변은 중간에 끊겼습니다. 위 작업은 이미 실행되었으니 다시 실행하지 마세요.)', createdAt: at },
  ]);
  expect(screen.getByText('끊긴 답변')).toBeTruthy();
  expect(screen.getByText('일정 추가 완료')).toBeTruthy();
  expect(screen.queryByText(/중간에 끊겼습니다/)).toBeNull();
  expect(screen.queryByText('답변이 끝까지 작성되지 않았습니다.')).toBeNull();
});

test('지난 대화를 불러올 때 401이면 다시 로그인 링크', async () => {
  respond = () => Response.json({ error: 'unauthorized' }, { status: 401 });
  renderPanel();
  act(() => panel.openConversation('c1'));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('로그인이 끝났습니다. 다시 로그인해 주세요.');
  expect(screen.getByRole('link', { name: '다시 로그인' }).getAttribute('href')).toBe('/auth/login');
});

test('대화를 만들 때 401이면 다시 로그인 링크를 보이고 쓴 글을 남긴다', async () => {
  respond = () => Response.json({ error: 'unauthorized' }, { status: 401 });
  renderPanel();
  const box = await screen.findByRole('textbox', { name: '메시지' });
  await userEvent.type(box, '첫 질문{Enter}');
  expect((await screen.findByRole('alert')).textContent).toContain('로그인이 끝났습니다. 다시 로그인해 주세요.');
  expect(screen.getByRole('link', { name: '다시 로그인' }).getAttribute('href')).toBe('/auth/login');
  expect((box as HTMLTextAreaElement).value).toBe('첫 질문');
});

test('지난 대화를 못 불러오면 오류와 다시 시도를 보인다', async () => {
  let attempts = 0;
  respond = () => (++attempts === 1 ? new Response(null, { status: 500 }) : Response.json(detail('c1', [])));
  renderPanel();
  act(() => panel.openConversation('c1'));
  expect((await screen.findByRole('alert')).textContent).toContain('문제가 생겼습니다. 잠시 뒤에 다시 시도해 주세요.');
  expect(screen.queryByRole('link', { name: '다시 로그인' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('textbox', { name: '메시지' })).toBeTruthy();
  expect(attempts).toBe(2);
});

test('결과 없이 끝난 Tool은 중단, 문구가 no result인 진짜 오류는 실패로 보인다', async () => {
  const at = '2026-12-09T00:00:00.000Z';
  await openC1([
    { role: 'user', content: '일정 지우고 보여 줘', createdAt: at },
    {
      role: 'assistant',
      content: [
        { type: 'tool-call', toolCallId: 'a', toolName: 'delete-schedule', input: {} },
        { type: 'tool-call', toolCallId: 'b', toolName: 'list-schedules', input: {} },
      ],
      createdAt: at,
    },
    {
      role: 'tool',
      content: [{ type: 'tool-result', toolCallId: 'a', toolName: 'delete-schedule', output: { type: 'error-text', value: 'no result' } }],
      createdAt: at,
    },
  ]);
  expect(screen.getByText('일정 삭제 실패')).toBeTruthy();
  expect(screen.getByText('일정 조회 중단')).toBeTruthy();
});
