// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ApiResult } from '@/lib/api';
import type { Conversation } from '@/lib/api-types';
import { SidebarProvider } from '@/components/ui/sidebar';
import { ChatProvider, useChatPanel } from './chat/chat-context';
import { ConversationList } from './conversation-list';

const apiGet = vi.fn<(path: string) => Promise<ApiResult<Conversation[]>>>();
vi.mock('@/lib/api', () => ({ apiGet: (path: string) => apiGet(path) }));
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

beforeEach(() => {
  // jsdom에는 matchMedia가 없다. 사이드바(useIsMobile)가 데스크톱 너비로 보게 한다.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  apiGet.mockReset();
  refresh.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function conversation(id: string, title: string): Conversation {
  const at = '2026-12-09T01:00:00.000Z';
  return { id, ownerId: 'owner', title, answeringUntil: null, createdAt: at, updatedAt: at };
}

function PanelProbe() {
  const { open, conversationId } = useChatPanel();
  return <output>{open ? `열림:${conversationId}` : '닫힘'}</output>;
}

async function renderList(): Promise<void> {
  const list = await ConversationList();
  const wrap = (node: ReactNode) => (
    <ChatProvider>
      <SidebarProvider>
        {node}
        <PanelProbe />
      </SidebarProvider>
    </ChatProvider>
  );
  render(wrap(list));
}

test('대화가 없으면 대화 기록이 없습니다를 보인다', async () => {
  apiGet.mockResolvedValue({ ok: true, data: [] });
  await renderList();
  expect(apiGet).toHaveBeenCalledWith('/conversations');
  expect(screen.getByText('대화 기록이 없습니다')).toBeTruthy();
});

test('불러오지 못하면 그 자리에 LoadError를 보인다', async () => {
  apiGet.mockResolvedValue({ ok: false, kind: 'unreachable' });
  await renderList();
  expect(screen.getByText('데이터를 불러오지 못했습니다.')).toBeTruthy();
});

test('제목을 API 순서대로 텍스트로 보이고, 누르면 그 대화로 패널을 연다', async () => {
  apiGet.mockResolvedValue({
    ok: true,
    data: [conversation('c2', '<b>최근</b> 대화'), conversation('c1', '예전 대화')],
  });
  await renderList();
  // 삭제 버튼(아이콘만 있음)은 빼고 본다.
  const buttons = screen.getAllByRole('button').filter((button) => button.textContent !== '');
  expect(buttons.map((button) => button.textContent)).toEqual(['<b>최근</b> 대화', '예전 대화']);
  expect(document.querySelector('b')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '예전 대화' }));
  expect(screen.getByRole('status').textContent).toBe('열림:c1');
});

function listOf(...items: Conversation[]) {
  apiGet.mockResolvedValue({ ok: true, data: items });
}

test('삭제는 확인 뒤 DELETE하고 refresh하며, 열린 대화였으면 패널을 새 대화로 비운다', async () => {
  listOf(conversation('c1', '예전 대화'), conversation('c2', '다른 대화'));
  const fetch = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetch);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  await renderList();
  await userEvent.click(screen.getByRole('button', { name: '예전 대화' }));
  expect(screen.getByRole('status').textContent).toBe('열림:c1');

  await userEvent.click(screen.getByRole('button', { name: '예전 대화 삭제' }));
  expect(confirm).toHaveBeenCalledWith('이 대화를 삭제할까요?');
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(fetch).toHaveBeenCalledWith('/api/conversations/c1', expect.objectContaining({ method: 'DELETE' }));
  expect(screen.getByRole('status').textContent).toBe('열림:null');
});

test('다른 대화를 지우면 열린 패널은 그대로다', async () => {
  listOf(conversation('c1', '예전 대화'), conversation('c2', '다른 대화'));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await renderList();
  await userEvent.click(screen.getByRole('button', { name: '예전 대화' }));
  await userEvent.click(screen.getByRole('button', { name: '다른 대화 삭제' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('status').textContent).toBe('열림:c1');
});

test('확인을 취소하면 지우지 않는다', async () => {
  listOf(conversation('c1', '예전 대화'));
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  await renderList();
  await userEvent.click(screen.getByRole('button', { name: '예전 대화 삭제' }));
  expect(fetch).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});

test('삭제에 실패하면 그 줄에 짧은 오류를 보이고 목록은 그대로다', async () => {
  listOf(conversation('c1', '예전 대화'));
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'unreachable' }, { status: 502 })));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await renderList();
  await userEvent.click(screen.getByRole('button', { name: '예전 대화 삭제' }));
  expect((await screen.findByRole('alert')).textContent).toBe('삭제하지 못했습니다.');
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '예전 대화' })).toBeTruthy();
});
