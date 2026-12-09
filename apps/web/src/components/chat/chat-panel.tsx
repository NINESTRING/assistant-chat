'use client';

import { useChat } from '@ai-sdk/react';
import { SendHorizontalIcon, SquareIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Conversation, ConversationDetail } from '@/lib/api-types';
import { ChatHttpError, chatErrorMessage, chatHttpErrorFrom, isLoginExpired, isRejectedBeforeSending } from './chat-error';
import { useChatPanel } from './chat-context';
import { toUIMessages, type ChatMessage } from './history';
import { MessageInput } from './message-input';
import { LoginLink, MessageList } from './message-list';
import { ConversationTransport } from './transport';

/** 새 대화의 제목: 첫 메시지의 앞 40자(코드 포인트 기준이라 이모지 같은 서로게이트 쌍을 가르지 않는다). */
const TITLE_LENGTH = 40;

export function titleOf(text: string): string {
  return Array.from(text.trim()).slice(0, TITLE_LENGTH).join('');
}

/**
 * 대화 패널의 본문: 메시지와 입력. 대화 한 벌(`session`)마다 상태를 새로 만든다. 패널을 닫거나 화면 폭이 바뀌어도 내려가지
 * 않는다(ChatPanelSlot이 늘 그려 둔다): 내려가면 useChat이 답변을 끊기 때문이다. 지난 대화는 `GET /api/conversations/:id`로
 * 불러오고, 새 대화는 첫 전송 때 만든다. 브라우저의 호출은 모두 같은 출처의 `/api/*`로 간다.
 */
export function ChatPanel() {
  const { session, conversationId, switchBlocked } = useChatPanel();
  return (
    <>
      {switchBlocked && (
        <p role="status" className="shrink-0 border-b bg-muted px-3 py-2 text-xs text-muted-foreground">
          답변이 끝난 뒤에 다른 대화를 열 수 있습니다.
        </p>
      )}
      <ChatSession key={session} conversationId={conversationId} />
    </>
  );
}

function ChatSession({ conversationId }: { conversationId: string | null }) {
  // 처음 받은 id만 쓴다: 새 대화가 첫 전송 때 받는 id(adoptConversation)로 다시 불러오지 않는다.
  const [initialId] = useState(conversationId);
  if (initialId === null) return <ChatConversation conversationId={null} initialMessages={[]} />;
  return <HistoryLoader conversationId={initialId} />;
}

type Loaded = { kind: 'loading' } | { kind: 'failed'; loginExpired: boolean } | { kind: 'ready'; messages: ChatMessage[] };

function HistoryLoader({ conversationId }: { conversationId: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw chatHttpErrorFrom(response);
        const detail = (await response.json()) as ConversationDetail;
        if (!controller.signal.aborted) setLoaded({ kind: 'ready', messages: toUIMessages(detail) });
      } catch (failure) {
        if (!controller.signal.aborted) setLoaded({ kind: 'failed', loginExpired: isLoginExpired(failure) });
      }
    })();
    return () => controller.abort();
  }, [conversationId, attempt]);

  if (loaded.kind === 'ready') return <ChatConversation conversationId={conversationId} initialMessages={loaded.messages} />;
  if (loaded.kind === 'failed') {
    return (
      <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm">
        {/* 401만 그 문구와 링크. 그 밖(없는 대화 포함)은 다시 시도하라는 일반 문구. */}
        <p className="text-muted-foreground">
          {loaded.loginExpired ? (
            <>
              {chatErrorMessage(new ChatHttpError(401))} <LoginLink />
            </>
          ) : (
            chatErrorMessage(null)
          )}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setLoaded({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          다시 시도
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col gap-3 p-3" aria-busy="true" aria-label="대화를 불러오는 중">
      <Skeleton className="h-9 w-2/3 self-end" />
      <Skeleton className="h-16 w-4/5" />
      <Skeleton className="h-9 w-1/2 self-end" />
    </div>
  );
}

function ChatConversation({
  conversationId,
  initialMessages,
}: {
  conversationId: string | null;
  initialMessages: ChatMessage[];
}) {
  const { consumePending, adoptConversation, reportBusy } = useChatPanel();
  const router = useRouter();
  // 대화 id는 transport가 가진다. 새 대화는 첫 전송 직전에 채운다(adopt).
  const [transport] = useState(() => new ConversationTransport(conversationId));
  const [input, setInput] = useState('');
  // 보내기를 누른 순간부터 답변이 끝날 때까지(대화 만들기 포함). 렌더를 기다리지 않는 사본이 ref다.
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [createError, setCreateError] = useState<unknown>(null);
  const createAbort = useRef<AbortController | null>(null);
  // 이 턴의 오류. onError가 onFinish보다 먼저 불린다.
  const turnError = useRef<unknown>(null);

  const { messages, status, error, sendMessage, stop, setMessages } = useChat<ChatMessage>({
    messages: initialMessages,
    transport,
    // 턴이 끝나면(다 받음, 오류, 중단 모두) 한 번 불린다: 본문의 데이터와 사이드바 대화 목록(서버 컴포넌트)을 다시 그린다.
    onError: (failure) => {
      turnError.current = failure;
    },
    onFinish: ({ isError, messages: all }) => {
      const last = all.at(-1);
      const rejected = isError && isRejectedBeforeSending(turnError.current);
      turnError.current = null;
      if (rejected && last?.role === 'user') {
        // 서버가 아무것도 하기 전에 거절한(4xx) 질문만 목록에서 빼고 입력란으로 돌려준다. 5xx·네트워크 실패는 API가
        // 질문을 저장했거나 Tool을 돌렸을 수 있어 그대로 둔다: 다시 보내면 쓰기가 두 번 될 수 있다.
        const text = last.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
        setMessages((current) => (current.at(-1)?.id === last.id ? current.slice(0, -1) : current));
        setInput((current) => (current === '' ? text : current));
      }
      router.refresh();
    },
  });

  const answering = status === 'submitted' || status === 'streaming';
  const busy = sending || answering;

  // 답변 중에는 다른 대화로 바꾸지 못하게 알린다: 이 컴포넌트가 내려가면 useChat이 답변을 끊는다.
  useEffect(() => {
    reportBusy(busy);
  }, [busy, reportBusy]);
  useEffect(
    () => () => {
      reportBusy(false);
      // 내려가면 대화 만들기를 끊는다: 아무도 그리지 않는 대화에 몰래 보내지 않는다.
      createAbort.current?.abort();
    },
    [reportBusy],
  );

  async function send(raw: string) {
    const text = raw.trim();
    if (text === '' || busy || sendingRef.current) return;
    // 렌더를 기다리지 않고 바로 알린다: 같은 틱에 다른 대화를 열려 해도 막힌다.
    sendingRef.current = true;
    reportBusy(true);
    setSending(true);
    setCreateError(null);
    setInput('');
    try {
      if (transport.conversationId === null) {
        const controller = new AbortController();
        createAbort.current = controller;
        try {
          const response = await fetch('/api/conversations', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: titleOf(text) }),
            signal: controller.signal,
          });
          if (!response.ok) throw chatHttpErrorFrom(response);
          const conversation = (await response.json()) as Pick<Conversation, 'id'>;
          // 그 사이 중단을 눌렀거나 패널이 내려갔으면 보내지 않는다.
          if (controller.signal.aborted) throw new DOMException('aborted', 'AbortError');
          transport.adopt(conversation.id);
          adoptConversation(conversation.id);
        } catch (failure) {
          // 메시지는 보내지 않았다. 중단(또는 내려감)이면 오류를 보이지 않는다. 쓴 글은 입력란에 남긴다.
          if (!controller.signal.aborted) setCreateError(failure);
          setInput((current) => (current === '' ? raw : current));
          return;
        } finally {
          createAbort.current = null;
        }
      }
      await sendMessage({ text });
    } finally {
      sendingRef.current = false;
      setSending(false);
      // 여기서는 턴이 돌고 있지 않다(만들기에 실패했거나 sendMessage가 끝났다). 다시 그려 busy 이펙트가 돌기를 기다리지
      // 않고 바로 알린다: 그 사이에 다른 대화를 열려 해도 막히지 않는다.
      reportBusy(false);
    }
  }

  // `startWith`로 받은 글은 한 번만 꺼내 보낸다. Strict Mode가 이펙트를 두 번 돌려도 두 번째 consumePending은 null이다.
  const sendPending = useEffectEvent((text: string) => void send(text));
  useEffect(() => {
    const pending = consumePending();
    if (pending === null) return;
    // 이펙트 안에서 바로 상태를 바꾸지 않고(react-hooks/set-state-in-effect) 다음 마이크로태스크에 보낸다.
    queueMicrotask(() => sendPending(pending));
  }, [consumePending]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function onStop() {
    createAbort.current?.abort();
    void stop();
  }

  // 대화 만들기 실패는 메시지를 보내기 전이다. useChat의 오류는 보낸 뒤라 서버가 받았을 수 있다.
  const failure = createError ?? error;
  const errorText = createError ? chatErrorMessage(createError) : error ? chatErrorMessage(error, { afterSend: true }) : null;
  return (
    <>
      <MessageList
        messages={messages}
        answering={answering}
        waiting={status === 'submitted'}
        errorText={errorText}
        loginLink={isLoginExpired(failure)}
      />
      <form onSubmit={onSubmit} className="flex shrink-0 items-end gap-2 border-t p-3">
        <MessageInput
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onEnter={() => void send(input)}
          aria-label="메시지"
          placeholder="비서에게 묻기…"
          rows={2}
          disabled={busy}
          className="max-h-40 min-h-9"
        />
        {busy ? (
          <Button type="button" variant="outline" onClick={onStop}>
            <SquareIcon aria-hidden />
            중단
          </Button>
        ) : (
          <Button type="submit" size="icon" aria-label="보내기">
            <SendHorizontalIcon />
          </Button>
        )}
      </form>
    </>
  );
}
