'use client';

import { useState, type FormEvent } from 'react';
import { SendHorizontalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useChatPanel } from './chat/chat-context';

/** 본문 아래의 "비서에게 묻기" 입력. 제출하면 새 대화로 패널을 연다. 보내는 일은 패널이 한다. */
export function AskBar() {
  const { startWith } = useChatPanel();
  const [text, setText] = useState('');

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed === '') return;
    // 답변 중이면 새 대화를 시작하지 않는다(패널이 알린다): 쓴 글은 그대로 둔다.
    if (startWith(trimmed)) setText('');
  }

  return (
    <form onSubmit={onSubmit} className="flex shrink-0 items-center gap-2 border-t bg-background p-3">
      <Input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="비서에게 묻기…"
        aria-label="비서에게 묻기"
        maxLength={30000} // apps/api의 메시지 길이 상한과 같다
        autoComplete="off"
      />
      <Button type="submit" size="icon" aria-label="보내기">
        <SendHorizontalIcon />
      </Button>
    </form>
  );
}
