// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AskBar } from '@/components/ask-bar';
import { ConversationItem } from '@/components/conversation-item';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ChatProvider, useChatPanel, type ChatPanelState } from './chat-context';
import { ChatPanelSlot } from './chat-panel-slot';
import { deferred, detail, sse, expectRefreshedOnce } from './chat-test-stream';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

interface Call {
  url: string;
  method: string;
  signal?: AbortSignal | null;
}

let calls: Call[];
let gate: ReturnType<typeof deferred>;
let createGate: ReturnType<typeof deferred>;
let consoleError: ReturnType<typeof vi.spyOn>;

// matchMedia 흉내: 폭을 바꾸면 듣는 쪽(useIsMobile)에 알린다.
let mobile = false;
const mediaListeners = new Set<() => void>();
function setMobile(next: boolean) {
  mobile = next;
  mediaListeners.forEach((listener) => listener());
}

beforeEach(() => {
  mobile = false;
  mediaListeners.clear();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return mobile;
    },
    addEventListener: (_: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => mediaListeners.delete(listener),
  }));
  calls = [];
  gate = deferred();
  createGate = deferred();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = { url: String(input), method: init?.method ?? 'GET', signal: init?.signal };
      calls.push(call);
      if (call.method === 'GET') return Response.json(detail(call.url.split('/').at(-1)!));
      if (call.url === '/api/conversations') {
        // 대화 만들기: createGate가 열릴 때까지 기다린다. 진짜 fetch처럼 abort되면 AbortError로 끝난다.
        await new Promise<void>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          void createGate.promise.then(resolve);
        });
        return Response.json({ id: 'new-1', title: 't' });
      }
      // 답변: 앞부분을 보내고 gate가 열릴 때까지 기다린 뒤 끝낸다.
      return sse(async (write) => {
        write({ type: 'start' });
        write({ type: 'text-start', id: 't1' });
        write({ type: 'text-delta', id: 't1', delta: '쓰는 중인 답' });
        await gate.promise;
        write({ type: 'text-delta', id: 't1', delta: ', 끝' });
        write({ type: 'text-end', id: 't1' });
        write({ type: 'finish', finishReason: 'stop' });
      });
    }),
  );
  consoleError = vi.spyOn(console, 'error');
});

afterEach(() => {
  gate.resolve();
  createGate.resolve();
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockRestore();
});

const handle: { current?: ChatPanelState } = {};
function Capture() {
  const state = useChatPanel();
  useEffect(() => {
    handle.current = state;
  });
  return null;
}
const panel = () => handle.current!;

function renderSlot() {
  return render(
    <ChatProvider>
      <SidebarProvider>
        <Capture />
        <ConversationItem id="c1" title="첫 대화" />
        <ConversationItem id="c2" title="다른 대화" />
        <AskBar />
        <ChatPanelSlot />
      </SidebarProvider>
    </ChatProvider>,
  );
}

const messagePost = () => calls.find((call) => call.method === 'POST' && call.url.endsWith('/messages'));

/** c1을 열고 메시지를 보내 답변이 오는 중인 상태로 만든다. */
async function startAnswering() {
  renderSlot();
  act(() => panel().openConversation('c1'));
  const box = await screen.findByRole('textbox', { name: '메시지' });
  await userEvent.type(box, '안녕{Enter}');
  expect(await screen.findByText('쓰는 중인 답')).toBeTruthy();
  await waitFor(() => expect(panel().busy).toBe(true));
  return box;
}

async function finishAnswer() {
  await act(async () => gate.resolve());
  await waitFor(() => expect(panel().busy).toBe(false));
}

test('닫혀 있으면 보이지 않고, 열면 닫기로 닫을 수 있다', async () => {
  renderSlot();
  expect(screen.queryByRole('complementary')).toBeNull();

  act(() => panel().openConversation('c1'));
  const aside = screen.getByRole('complementary', { name: '비서와 대화' });
  // 패널은 자기 입력을 가진다(폰에서는 패널이 아래 입력을 덮는다).
  expect(await within(aside).findByRole('textbox', { name: '메시지' })).toBeTruthy();

  await userEvent.click(within(aside).getByRole('button', { name: '닫기' }));
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(panel().conversationId).toBe('c1');
});

test('답변 중에 닫아도 답변은 계속되고, 끝나면 refresh를 한 번 부르며, 다시 열면 답이 있다', async () => {
  await startAnswering();
  await userEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(messagePost()!.signal!.aborted).toBe(false);

  await finishAnswer();
  expect(messagePost()!.signal!.aborted).toBe(false);
  await expectRefreshedOnce(refresh);

  act(() => panel().openConversation('c1'));
  expect(screen.getByText('쓰는 중인 답, 끝')).toBeTruthy();
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('답변 중에 화면 폭이 바뀌어도 답변은 끊기지 않는다', async () => {
  await startAnswering();
  act(() => setMobile(true));
  expect(screen.getByRole('dialog', { name: '비서와 대화' })).toBeTruthy();
  expect(screen.getByText('쓰는 중인 답')).toBeTruthy();
  act(() => setMobile(false));
  expect(screen.getByRole('complementary', { name: '비서와 대화' })).toBeTruthy();
  expect(messagePost()!.signal!.aborted).toBe(false);

  await finishAnswer();
  expect(screen.getByText('쓰는 중인 답, 끝')).toBeTruthy();
  expect(messagePost()!.signal!.aborted).toBe(false);
  await expectRefreshedOnce(refresh);
});

test('답변 중에 다른 대화나 새 대화로 바꾸려 하면 바꾸지 않고 알린다', async () => {
  await startAnswering();
  await userEvent.click(screen.getByRole('button', { name: '다른 대화' }));
  expect(panel().conversationId).toBe('c1');
  expect(screen.getByRole('status').textContent).toBe('답변이 끝난 뒤에 다른 대화를 열 수 있습니다.');

  const ask = screen.getByRole('textbox', { name: '비서에게 묻기' });
  await userEvent.type(ask, '다음 질문{Enter}');
  expect((ask as HTMLInputElement).value).toBe('다음 질문');
  expect(panel().conversationId).toBe('c1');

  expect(messagePost()!.signal!.aborted).toBe(false);
  expect(calls.filter((call) => call.url === '/api/conversations/c2')).toHaveLength(0);
  expect(screen.getByText('쓰는 중인 답')).toBeTruthy();

  await finishAnswer();
  expect(screen.queryByText('답변이 끝난 뒤에 다른 대화를 열 수 있습니다.')).toBeNull();
  // 끝난 뒤에는 바꿀 수 있다.
  await userEvent.click(screen.getByRole('button', { name: '다른 대화' }));
  expect(panel().conversationId).toBe('c2');
});

test('답변 중인 대화는 지울 수 없다(다른 대화는 지울 수 있다)', async () => {
  await startAnswering();
  expect((screen.getByRole('button', { name: '첫 대화 삭제' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: '다른 대화 삭제' }) as HTMLButtonElement).disabled).toBe(false);
  await finishAnswer();
  expect((screen.getByRole('button', { name: '첫 대화 삭제' }) as HTMLButtonElement).disabled).toBe(false);
});

test('중단은 여전히 답변을 끊는다', async () => {
  await startAnswering();
  await userEvent.click(screen.getByRole('button', { name: '중단' }));
  await waitFor(() => expect(messagePost()!.signal!.aborted).toBe(true));
  await expectRefreshedOnce(refresh);
  expect(panel().busy).toBe(false);
});

test('보내자마자 같은 틱에 다른 대화를 열려 해도 막는다', async () => {
  renderSlot();
  act(() => panel().openConversation('c1'));
  const box = await screen.findByRole('textbox', { name: '메시지' });
  await userEvent.type(box, '안녕');
  const before = panel();
  act(() => {
    fireEvent.submit(box.closest('form')!);
    before.openConversation('c2');
  });
  expect(panel().conversationId).toBe('c1');
  expect(await screen.findByText('쓰는 중인 답')).toBeTruthy();
  expect(messagePost()!.signal!.aborted).toBe(false);
  expect(calls.filter((call) => call.url === '/api/conversations/c2')).toHaveLength(0);
  await finishAnswer();
});

test('대화를 만드는 중에 패널이 내려가면 만들기를 끊고 메시지를 보내지 않는다', async () => {
  const view = renderSlot();
  act(() => {
    panel().startWith('새 질문');
  });
  await waitFor(() => expect(calls.some((call) => call.url === '/api/conversations')).toBe(true));
  const create = calls.find((call) => call.url === '/api/conversations')!;
  view.unmount();
  expect(create.signal!.aborted).toBe(true);
  await act(async () => {
    createGate.resolve();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(messagePost()).toBeUndefined();
});
