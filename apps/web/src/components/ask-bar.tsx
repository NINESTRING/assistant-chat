'use client';

import { useState, type FormEvent } from 'react';
import { SendHorizontalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useChatPanel } from './chat/chat-context';
import { MessageInput } from './chat/message-input';

/**
 * 본문 아래의 "비서에게 묻기" 입력. 제출하면 새 대화로 패널을 연다. 보내는 일은 패널이 한다. 여러 줄 입력칸이라 붙여 넣은
 * 줄바꿈이 그대로 간다. 한 줄로 시작해 글만큼 자라고(field-sizing) 몇 줄 뒤부터는 스크롤한다.
 */
export function AskBar() {
  const { startWith } = useChatPanel();
  const [text, setText] = useState('');

  function send() {
    const trimmed = text.trim();
    if (trimmed === '') return;
    // 답변 중이면 새 대화를 시작하지 않는다(패널이 알린다): 쓴 글은 그대로 둔다.
    if (startWith(trimmed)) setText('');
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  return (
    <form onSubmit={onSubmit} className="flex shrink-0 items-end gap-2 border-t bg-background p-3">
      <MessageInput
        value={text}
        onChange={(event) => setText(event.target.value)}
        onEnter={send}
        placeholder="비서에게 묻기…"
        aria-label="비서에게 묻기"
        rows={1}
        autoComplete="off"
        className="field-sizing-content max-h-32 min-h-8 py-1"
      />
      <Button type="submit" size="icon" aria-label="보내기">
        <SendHorizontalIcon />
      </Button>
    </form>
  );
}
