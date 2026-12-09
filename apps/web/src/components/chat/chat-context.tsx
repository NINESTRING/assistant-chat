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
  /** 패널이 답변 중이다(대화 만들기 포함). 이 동안에는 다른 대화로 바꾸지 않는다: 바꾸면 답변이 끊긴다. */
  busy: boolean;
  /** 답변 중에 다른 대화를 열려고 했다. 답변이 끝나면 지운다. */
  switchBlocked: boolean;
  /** 답변 중에 다른 대화면 바꾸지 않고 패널만 연다. */
  openConversation(id: string): void;
  /** 새 대화를 시작했으면 true. 답변 중이면 시작하지 않고 false(부른 쪽은 글을 남긴다). */
  startWith(text: string): boolean;
  /** 패널을 숨긴다. 답변은 계속된다. */
  close(): void;
  consumePending(): string | null;
  /** 패널이 첫 전송 때 만든 대화의 id를 둔다. 보이는 대화는 그대로다. */
  adoptConversation(id: string): void;
  /** 그 대화가 열려 있으면 새 대화로 비운다(삭제한 뒤). 답변 중이면 아무것도 하지 않는다. */
  forgetConversation(id: string): void;
  /** 패널이 답변 중인지 알린다. */
  reportBusy(busy: boolean): void;
}

interface State {
  open: boolean;
  conversationId: string | null;
  pendingText: string | null;
  session: number;
  busy: boolean;
  switchBlocked: boolean;
}

const ChatPanelContext = createContext<ChatPanelState | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({
    open: false,
    conversationId: null,
    pendingText: null,
    session: 0,
    busy: false,
    switchBlocked: false,
  });
  // pendingText의 사본. consumePending이 렌더를 기다리지 않고 지금 값을 꺼내 비울 수 있게 한다
  // (setState의 updater는 언제 도는지 보장되지 않아 거기서 값을 꺼낼 수 없다).
  const pendingRef = useRef<string | null>(null);
  // busy의 사본. startWith가 바로 답해야 한다(부른 쪽이 글을 지울지 정한다).
  const busyRef = useRef(false);

  const openConversation = useCallback((id: string) => {
    if (!busyRef.current) pendingRef.current = null;
    setState((prev) => {
      if (prev.conversationId === id) return { ...prev, open: true }; // 같은 대화: 그대로 보인다
      if (prev.busy) return { ...prev, open: true, switchBlocked: true };
      return { ...prev, open: true, conversationId: id, pendingText: null, session: prev.session + 1, switchBlocked: false };
    });
  }, []);

  const startWith = useCallback((text: string): boolean => {
    if (busyRef.current) {
      setState((prev) => ({ ...prev, open: true, switchBlocked: true }));
      return false;
    }
    pendingRef.current = text;
    setState((prev) => ({ ...prev, open: true, conversationId: null, pendingText: text, session: prev.session + 1 }));
    return true;
  }, []);

  const adoptConversation = useCallback((id: string) => {
    setState((prev) => ({ ...prev, conversationId: id }));
  }, []);

  const forgetConversation = useCallback((id: string) => {
    setState((prev) =>
      prev.conversationId === id && !prev.busy
        ? { ...prev, conversationId: null, pendingText: null, session: prev.session + 1 }
        : prev,
    );
  }, []);

  // 닫아도 conversationId와 답변은 남긴다: 다시 열면 같은 대화로 돌아간다.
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

  const reportBusy = useCallback((busy: boolean) => {
    busyRef.current = busy;
    setState((prev) =>
      prev.busy === busy && (busy || !prev.switchBlocked) ? prev : { ...prev, busy, switchBlocked: busy && prev.switchBlocked },
    );
  }, []);

  const value = useMemo<ChatPanelState>(
    () => ({
      ...state,
      openConversation,
      startWith,
      close,
      consumePending,
      adoptConversation,
      forgetConversation,
      reportBusy,
    }),
    [state, openConversation, startWith, close, consumePending, adoptConversation, forgetConversation, reportBusy],
  );

  return <ChatPanelContext.Provider value={value}>{children}</ChatPanelContext.Provider>;
}

export function useChatPanel(): ChatPanelState {
  const context = useContext(ChatPanelContext);
  if (!context) throw new Error('useChatPanel은 ChatProvider 안에서만 쓸 수 있습니다.');
  return context;
}
