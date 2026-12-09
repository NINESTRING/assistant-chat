'use client';

import { useChat } from '@ai-sdk/react';
import { SendHorizontalIcon, SquareIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Conversation, ConversationDetail } from '@/lib/api-types';
import { chatErrorMessage, chatHttpErrorFrom } from './chat-error';
import { useChatPanel } from './chat-context';
import { toUIMessages, type ChatMessage } from './history';
import { MessageList } from './message-list';
import { ConversationTransport } from './transport';

/** apps/api의 메시지 길이 상한과 같다. */
const MAX_LENGTH = 30000;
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

type Loaded = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; messages: ChatMessage[] };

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
      } catch {
        if (!controller.signal.aborted) setLoaded({ kind: 'failed' });
      }
    })();
    return () => controller.abort();
  }, [conversationId, attempt]);

  if (loaded.kind === 'ready') return <ChatConversation conversationId={conversationId} initialMessages={loaded.messages} />;
  if (loaded.kind === 'failed') {
    return (
      <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm">
        <p className="text-muted-foreground">{chatErrorMessage(null)}</p>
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
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<unknown>(null);
  const createAbort = useRef<AbortController | null>(null);

  const { messages, status, error, sendMessage, stop, setMessages } = useChat<ChatMessage>({
    messages: initialMessages,
    transport,
    // 턴이 끝나면(다 받음, 오류, 중단 모두) 한 번 불린다: 본문의 데이터와 사이드바 대화 목록(서버 컴포넌트)을 다시 그린다.
    onFinish: ({ isError, messages: all }) => {
      const last = all.at(-1);
      if (isError && last?.role === 'user') {
        // 답이 하나도 오지 않은 채 실패한 질문은 서버에 저장되지 않았다: 목록에서 빼고 입력란으로 돌려준다.
        const text = last.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
        setMessages((current) => (current.at(-1)?.id === last.id ? current.slice(0, -1) : current));
        setInput((current) => (current === '' ? text : current));
      }
      router.refresh();
    },
  });

  const answering = status === 'submitted' || status === 'streaming';
  const busy = creating || answering;

  // 답변 중에는 다른 대화로 바꾸지 못하게 알린다: 이 컴포넌트가 내려가면 useChat이 답변을 끊는다.
  useEffect(() => {
    reportBusy(busy);
  }, [busy, reportBusy]);
  useEffect(() => () => reportBusy(false), [reportBusy]);

  async function send(raw: string) {
    const text = raw.trim();
    if (text === '' || busy) return;
    setCreateError(null);
    setInput('');
    if (transport.conversationId === null) {
      const controller = new AbortController();
      createAbort.current = controller;
      setCreating(true);
      try {
        const response = await fetch('/api/conversations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: titleOf(text) }),
          signal: controller.signal,
        });
        if (!response.ok) throw chatHttpErrorFrom(response);
        const conversation = (await response.json()) as Pick<Conversation, 'id'>;
        transport.adopt(conversation.id);
        adoptConversation(conversation.id);
      } catch (failure) {
        // 중단을 누른 것이면 오류를 보이지 않는다. 어느 쪽이든 쓴 글은 입력란에 남긴다.
        if (!controller.signal.aborted) setCreateError(failure);
        setInput((current) => (current === '' ? raw : current));
        return;
      } finally {
        createAbort.current = null;
        setCreating(false);
      }
    }
    await sendMessage({ text });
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

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 한글 조합 중의 Enter(isComposing, 옛 브라우저는 keyCode 229)는 글자를 확정할 뿐 보내지 않는다.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    void send(input);
  }

  function onStop() {
    createAbort.current?.abort();
    void stop();
  }

  const failure = createError ?? error;
  return (
    <>
      <MessageList
        messages={messages}
        answering={answering}
        waiting={status === 'submitted'}
        errorText={failure ? chatErrorMessage(failure) : null}
      />
      <form onSubmit={onSubmit} className="flex shrink-0 items-end gap-2 border-t p-3">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="메시지"
          placeholder="비서에게 묻기…"
          rows={2}
          maxLength={MAX_LENGTH}
          disabled={busy}
          className="max-h-40 min-h-9 flex-1 resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"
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
