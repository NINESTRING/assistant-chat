'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

/** 대화 패널의 화면 상태만 담는다. 메시지, 토큰, 세션은 여기에 두지 않는다. */
export interface ChatPanelState {
  open: boolean;
  /** null이면 새 대화 */
  conversationId: string | null;
  /** `startWith`로 받은 첫 글. 패널이 보내기 전에 `consumePending`으로 꺼내 비운다. */
  pendingText: string | null;
  /**
   * 패널이 보이는 대화 한 벌의 번호. 다른 대화를 열거나 새 대화를 시작하면 바뀐다: 패널은 이 값으로 대화 상태를 새로 만든다.
   * 새 대화가 첫 전송 때 id를 받는 것(`adoptConversation`)으로는 바뀌지 않는다.
   */
  session: number;
  openConversation(id: string): void;
  startWith(text: string): void;
  close(): void;
  consumePending(): string | null;
  /** 패널이 첫 전송 때 만든 대화의 id를 둔다. 보이는 대화는 그대로다. */
  adoptConversation(id: string): void;
  /** 그 대화가 열려 있으면 새 대화로 비운다(삭제한 뒤). */
  forgetConversation(id: string): void;
}

interface State {
  open: boolean;
  conversationId: string | null;
  pendingText: string | null;
  session: number;
}

const ChatPanelContext = createContext<ChatPanelState | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ open: false, conversationId: null, pendingText: null, session: 0 });
  // pendingText의 사본. consumePending이 렌더를 기다리지 않고 지금 값을 꺼내 비울 수 있게 한다
  // (setState의 updater는 언제 도는지 보장되지 않아 거기서 값을 꺼낼 수 없다).
  const pendingRef = useRef<string | null>(null);

  const openConversation = useCallback((id: string) => {
    pendingRef.current = null;
    // 이미 보이는 대화를 다시 누르면 대화 상태를 그대로 둔다(답변 중이어도 끊지 않는다).
    setState((prev) => ({
      open: true,
      conversationId: id,
      pendingText: null,
      session: prev.conversationId === id ? prev.session : prev.session + 1,
    }));
  }, []);

  const startWith = useCallback((text: string) => {
    pendingRef.current = text;
    setState((prev) => ({ open: true, conversationId: null, pendingText: text, session: prev.session + 1 }));
  }, []);

  const adoptConversation = useCallback((id: string) => {
    setState((prev) => ({ ...prev, conversationId: id }));
  }, []);

  const forgetConversation = useCallback((id: string) => {
    setState((prev) =>
      prev.conversationId === id ? { ...prev, conversationId: null, pendingText: null, session: prev.session + 1 } : prev,
    );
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
    () => ({ ...state, openConversation, startWith, close, consumePending, adoptConversation, forgetConversation }),
    [state, openConversation, startWith, close, consumePending, adoptConversation, forgetConversation],
  );

  return <ChatPanelContext.Provider value={value}>{children}</ChatPanelContext.Provider>;
}

export function useChatPanel(): ChatPanelState {
  const context = useContext(ChatPanelContext);
  if (!context) throw new Error('useChatPanel은 ChatProvider 안에서만 쓸 수 있습니다.');
  return context;
}
