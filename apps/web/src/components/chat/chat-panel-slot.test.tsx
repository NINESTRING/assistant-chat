// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ChatProvider, useChatPanel, type ChatPanelState } from './chat-context';
import { ChatPanelSlot } from './chat-panel-slot';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => {
  // 패널이 여는 대화의 기록(빈 대화)
  vi.stubGlobal('fetch', async () =>
    Response.json({ id: 'c1', ownerId: 'o', title: 't', answeringUntil: null, createdAt: '', updatedAt: '', messages: [] }),
  );
  // 데스크톱 너비: 오른쪽 칸으로 그린다.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('닫혀 있으면 아무것도 그리지 않고, 열면 닫기로 닫을 수 있다', async () => {
  let panel: ChatPanelState | undefined;
  function Capture() {
    panel = useChatPanel();
    return null;
  }
  render(
    <ChatProvider>
      <Capture />
      <ChatPanelSlot />
    </ChatProvider>,
  );
  expect(screen.queryByRole('complementary')).toBeNull();

  act(() => panel!.openConversation('c1'));
  const aside = screen.getByRole('complementary', { name: '비서와 대화' });
  // 패널은 자기 입력을 가진다(폰에서는 시트가 아래 입력을 덮는다).
  expect(await within(aside).findByRole('textbox', { name: '메시지' })).toBeTruthy();

  await userEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.queryByRole('complementary')).toBeNull();
  expect(panel!.conversationId).toBe('c1');
});
