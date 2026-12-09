// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { ChatProvider, useChatPanel } from './chat-context';

afterEach(cleanup);

function setup() {
  return renderHook(() => useChatPanel(), { wrapper: ChatProvider });
}

test('처음에는 닫혀 있고 대화도 보낼 글도 없다', () => {
  const { result } = setup();
  expect(result.current.open).toBe(false);
  expect(result.current.conversationId).toBeNull();
  expect(result.current.pendingText).toBeNull();
});

test('startWith는 새 대화로 패널을 열고 보낼 글을 둔다', () => {
  const { result } = setup();
  act(() => result.current.openConversation('c1'));
  act(() => result.current.startWith('이번 달 지출은?'));
  expect(result.current.open).toBe(true);
  expect(result.current.conversationId).toBeNull();
  expect(result.current.pendingText).toBe('이번 달 지출은?');
});

test('consumePending은 보낼 글을 한 번만 돌려주고 비운다', () => {
  const { result } = setup();
  act(() => result.current.startWith('안녕'));
  let first: string | null = null;
  let second: string | null = 'x';
  act(() => {
    first = result.current.consumePending();
  });
  act(() => {
    second = result.current.consumePending();
  });
  expect(first).toBe('안녕');
  expect(second).toBeNull();
  expect(result.current.pendingText).toBeNull();
});

test('openConversation은 그 대화로 열고 보낼 글을 지운다', () => {
  const { result } = setup();
  act(() => result.current.startWith('안녕'));
  act(() => result.current.openConversation('c2'));
  expect(result.current.open).toBe(true);
  expect(result.current.conversationId).toBe('c2');
  expect(result.current.pendingText).toBeNull();
});

test('close는 닫지만 대화 id는 남긴다', () => {
  const { result } = setup();
  act(() => result.current.openConversation('c3'));
  act(() => result.current.close());
  expect(result.current.open).toBe(false);
  expect(result.current.conversationId).toBe('c3');
});

test('Provider 밖에서 쓰면 던진다', () => {
  expect(() => renderHook(() => useChatPanel())).toThrow('ChatProvider');
});

test('session은 다른 대화를 열거나 새 대화를 시작할 때만 바뀐다', () => {
  const { result } = setup();
  const first = result.current.session;
  act(() => result.current.openConversation('c1'));
  const opened = result.current.session;
  expect(opened).not.toBe(first);
  act(() => result.current.openConversation('c1'));
  expect(result.current.session).toBe(opened);
  act(() => result.current.startWith('안녕'));
  expect(result.current.session).not.toBe(opened);
});

test('adoptConversation은 새로 만든 대화의 id를 두되 session과 보낼 글은 그대로 둔다', () => {
  const { result } = setup();
  act(() => result.current.startWith('안녕'));
  const session = result.current.session;
  act(() => result.current.adoptConversation('c9'));
  expect(result.current.conversationId).toBe('c9');
  expect(result.current.session).toBe(session);
  expect(result.current.open).toBe(true);
  expect(result.current.pendingText).toBe('안녕');
});

test('답변 중에는 다른 대화를 열거나 새 대화를 시작하지 않고 패널만 열어 알린다', () => {
  const { result } = setup();
  act(() => result.current.openConversation('c1'));
  act(() => result.current.reportBusy(true));
  act(() => result.current.close());
  const session = result.current.session;

  act(() => result.current.openConversation('c2'));
  expect(result.current).toMatchObject({ open: true, conversationId: 'c1', session, switchBlocked: true });

  let started = true;
  act(() => {
    started = result.current.startWith('새 질문');
  });
  expect(started).toBe(false);
  expect(result.current).toMatchObject({ conversationId: 'c1', session, pendingText: null });

  act(() => result.current.forgetConversation('c1'));
  expect(result.current.conversationId).toBe('c1');

  // 같은 대화를 다시 여는 것은 막지 않는다.
  act(() => result.current.openConversation('c1'));
  expect(result.current.session).toBe(session);

  act(() => result.current.reportBusy(false));
  expect(result.current.switchBlocked).toBe(false);
  act(() => result.current.openConversation('c2'));
  expect(result.current.conversationId).toBe('c2');
});

test('forgetConversation은 열린 대화일 때만 새 대화로 비운다', () => {
  const { result } = setup();
  act(() => result.current.openConversation('c1'));
  const session = result.current.session;
  act(() => result.current.forgetConversation('c2'));
  expect(result.current.conversationId).toBe('c1');
  expect(result.current.session).toBe(session);
  act(() => result.current.forgetConversation('c1'));
  expect(result.current.conversationId).toBeNull();
  expect(result.current.session).not.toBe(session);
  expect(result.current.open).toBe(true);
});
