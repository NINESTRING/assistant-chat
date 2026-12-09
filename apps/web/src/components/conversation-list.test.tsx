// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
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
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  // jsdom에는 matchMedia가 없다. 사이드바(useIsMobile)가 데스크톱 너비로 보게 한다.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  apiGet.mockReset();
  vi.unstubAllGlobals();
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
  const buttons = screen.getAllByRole('button');
  expect(buttons.map((button) => button.textContent)).toEqual(['<b>최근</b> 대화', '예전 대화']);
  expect(document.querySelector('b')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '예전 대화' }));
  expect(screen.getByRole('status').textContent).toBe('열림:c1');
});
