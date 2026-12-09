'use client';

import { XIcon } from 'lucide-react';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
import { useChatPanel } from './chat-context';
import { ChatPanel } from './chat-panel';

/**
 * 대화 패널 자리. 데스크톱에서는 본문 옆 오른쪽 칸(본문을 덮지 않는다), 폰에서는 화면 전체를 덮는 대화상자.
 *
 * 패널(과 그 안의 useChat)은 한 번 그리면 내려가지 않는다: 닫으면 숨기기만 하고, 화면 폭이 바뀌면 같은 요소의 모양과
 * 역할만 바꾼다. useChat은 내려갈 때 답변을 끊는데, 끊긴 답변은 쓰기 Tool을 도중에 자를 수 있어(다시 보내면 일정·일기가
 * 두 번 생길 수 있다) 답변은 `중단`을 눌렀을 때만 끊는다. 그래서 shadcn Sheet(닫으면 내용을 내린다)를 쓰지 않는다.
 * 패널이 아래 입력(AskBar)을 덮는 폰에서도 패널은 자기 입력을 가진다.
 */
export function ChatPanelSlot() {
  const { open, close } = useChatPanel();
  const isMobile = useIsMobile();
  const ref = useRef<HTMLElement>(null);

  // 폰에서 열리면 대화상자 안으로 초점을 옮긴다.
  useEffect(() => {
    if (open && isMobile) ref.current?.focus();
  }, [open, isMobile]);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (isMobile && event.key === 'Escape') close();
  }

  return (
    <aside
      ref={ref}
      aria-label="비서와 대화"
      hidden={!open}
      role={isMobile ? 'dialog' : undefined}
      aria-modal={isMobile ? true : undefined}
      tabIndex={isMobile ? -1 : undefined}
      onKeyDown={onKeyDown}
      className={cn(
        open ? 'flex' : 'hidden',
        'flex-col bg-background outline-none',
        isMobile ? 'fixed inset-0 z-50' : 'h-full w-[400px] shrink-0 border-l',
      )}
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b px-3">
        <h2 className="text-sm font-medium">비서와 대화</h2>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="닫기" onClick={close}>
          <XIcon />
        </Button>
      </div>
      <ChatPanel />
    </aside>
  );
}
