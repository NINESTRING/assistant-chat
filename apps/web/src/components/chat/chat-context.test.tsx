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
