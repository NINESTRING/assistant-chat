'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

/** 대화 패널의 화면 상태만 담는다. 메시지, 토큰, 세션은 여기에 두지 않는다. */
export interface ChatPanelState {
  open: boolean;
  /** null이면 새 대화 */
  conversationId: string | null;
  /** `startWith`로 받은 첫 글. 패널이 보내기 전에 `consumePending`으로 꺼내 비운다. */
  pendingText: string | null;
  openConversation(id: string): void;
  startWith(text: string): void;
  close(): void;
  consumePending(): string | null;
}

interface State {
  open: boolean;
  conversationId: string | null;
  pendingText: string | null;
}

const ChatPanelContext = createContext<ChatPanelState | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ open: false, conversationId: null, pendingText: null });
  // pendingText의 사본. consumePending이 렌더를 기다리지 않고 지금 값을 꺼내 비울 수 있게 한다
  // (setState의 updater는 언제 도는지 보장되지 않아 거기서 값을 꺼낼 수 없다).
  const pendingRef = useRef<string | null>(null);

  const openConversation = useCallback((id: string) => {
    pendingRef.current = null;
    setState({ open: true, conversationId: id, pendingText: null });
  }, []);

  const startWith = useCallback((text: string) => {
    pendingRef.current = text;
    setState({ open: true, conversationId: null, pendingText: text });
  }, []);

  // 닫아도 conversationId는 남긴다: 다시 열면 같은 대화로 돌아간다.
  const close = useCallback(() => {
    setState((prev) => ({ ...prev, open: false }));
  }, []);

  // 한 번만 꺼낸다: 패널이 같은 글을 두 번 보내지 않게(Strict Mode의 이펙트 두 번 실행 포함).
  const consumePending = useCallback((): string | null => {
    const taken = pendingRef.current;
    if (taken === null) return null;
    pendingRef.current = null;
    setState((prev) => ({ ...prev, pendingText: null }));
    return taken;
  }, []);

  const value = useMemo<ChatPanelState>(
    () => ({ ...state, openConversation, startWith, close, consumePending }),
    [state, openConversation, startWith, close, consumePending],
  );

  return <ChatPanelContext.Provider value={value}>{children}</ChatPanelContext.Provider>;
}

export function useChatPanel(): ChatPanelState {
  const context = useContext(ChatPanelContext);
  if (!context) throw new Error('useChatPanel은 ChatProvider 안에서만 쓸 수 있습니다.');
  return context;
}
