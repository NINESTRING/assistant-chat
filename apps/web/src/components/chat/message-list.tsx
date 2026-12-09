'use client';

import { getToolName, isToolUIPart } from 'ai';
import { useEffect, useRef } from 'react';
import { hasNoResult, type ChatMessage } from './history';
import { ToolLine } from './tool-line';

const INCOMPLETE = '답변이 끝까지 작성되지 않았습니다.';

/**
 * 대화의 메시지들. 텍스트는 텍스트로만 그린다(HTML·마크다운으로 해석하지 않는다, 줄바꿈은 그대로).
 * 오류는 목록 끝에 한 문장으로 보인다. 새 내용이 오면 맨 아래로 내린다.
 */
export function MessageList({
  messages,
  answering,
  waiting,
  errorText,
  loginLink = false,
}: {
  messages: ChatMessage[];
  /** 답변이 오는 중(요청을 보냈거나 스트림을 받는 중) */
  answering: boolean;
  /** 요청을 보냈고 아직 아무것도 오지 않음 */
  waiting: boolean;
  errorText: string | null;
  /** 오류가 로그인 만료(401)다: 문구 옆에 `다시 로그인` 링크를 둔다. 쓴 글이 있을 수 있어 저절로 옮겨 가지 않는다. */
  loginLink?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, answering, errorText]);

  const last = messages.at(-1);
  // 질문만 남고 답이 오지 않은 채 끝남(답이 오기 전에 중단).
  const unanswered = !answering && errorText === null && last?.role === 'user';

  return (
    <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
      {messages.length === 0 && !errorText && (
        <p className="m-auto text-center text-sm text-muted-foreground">기록이나 일정에 대해 물어보세요.</p>
      )}
      {messages.map((message, index) =>
        message.role === 'user' ? (
          <UserBubble key={message.id} message={message} />
        ) : (
          <AssistantMessage
            key={message.id}
            message={message}
            answering={answering && index === messages.length - 1}
            failed={errorText !== null && index === messages.length - 1}
          />
        ),
      )}
      {waiting && last?.role === 'user' && <p className="text-xs text-muted-foreground">답변을 기다리는 중…</p>}
      {unanswered && <Notice>{INCOMPLETE}</Notice>}
      {errorText !== null && (
        <p role="alert" className="text-sm text-destructive">
          {errorText}
          {loginLink && (
            <>
              {' '}
              <LoginLink />
            </>
          )}
        </p>
      )}
    </div>
  );
}

function UserBubble({ message }: { message: ChatMessage }) {
  const text = message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
  return (
    <p className="max-w-[85%] self-end rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap break-words text-primary-foreground">
      {text}
    </p>
  );
}

function AssistantMessage({ message, answering, failed }: { message: ChatMessage; answering: boolean; failed: boolean }) {
  const hasText = message.parts.some((part) => part.type === 'text' && part.text.trim() !== '');
  const interrupted = message.parts.some((part) => part.type === 'data-interrupted');
  const body = message.parts.map((part, index) => {
    if (part.type === 'text') {
      if (part.text.trim() === '') return null;
      return (
        <p key={index} className="text-sm whitespace-pre-wrap break-words">
          {part.text}
        </p>
      );
    }
    if (part.type === 'data-interrupted') {
      return <Notice key={index}>끊긴 답변</Notice>;
    }
    if (isToolUIPart(part)) {
      return (
        <ToolLine
          key={part.toolCallId}
          name={getToolName(part)}
          state={part.state}
          noResult={hasNoResult(part)}
          answering={answering}
        />
      );
    }
    return null; // step-start, reasoning 등은 그리지 않는다
  });
  return (
    <div className="flex max-w-[95%] flex-col gap-1.5 self-start">
      {body}
      {/* 끝났는데 텍스트가 없으면(단계 상한, 중단) 알린다. 오류로 끝났으면 오류 문장이 대신한다. */}
      {!answering && !hasText && !interrupted && !failed && <Notice>{INCOMPLETE}</Notice>}
    </div>
  );
}

/**
 * `/auth/login`은 Route Handler(IdP로 보내는 전체 이동)라 next/link가 아니라 <a>다. 새 탭으로 열지 않는다: 로그인이 끝나면
 * `/`로 돌아온다.
 */
export function LoginLink() {
  return (
    <a href="/auth/login" className="font-medium underline underline-offset-4">
      다시 로그인
    </a>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted-foreground italic">{children}</p>;
}
