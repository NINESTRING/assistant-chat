'use client';

import type { ComponentProps, KeyboardEvent } from 'react';
import { cn } from 'cn';

/** apps/api의 메시지 길이 상한과 같다. */
export const MAX_MESSAGE_LENGTH = 30000;

/**
 * 비서에게 보낼 글의 여러 줄 입력칸. 대화 패널과 아래 입력(AskBar)이 같이 쓴다: 줄바꿈이 든 글(카드 명세 붙여 넣기 등)을
 * 그대로 보낸다. Enter는 `onEnter`, Shift+Enter는 줄바꿈. 한글 조합 중의 Enter(isComposing, 옛 브라우저는 keyCode 229)는
 * 글자를 확정할 뿐 보내지 않는다.
 */
export function MessageInput({
  onEnter,
  className,
  ...props
}: Omit<ComponentProps<'textarea'>, 'onKeyDown' | 'maxLength'> & { onEnter: () => void }) {
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    onEnter();
  }

  return (
    <textarea
      {...props}
      onKeyDown={onKeyDown}
      maxLength={MAX_MESSAGE_LENGTH}
      className={cn(
        'flex-1 resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30',
        className,
      )}
    />
  );
}
