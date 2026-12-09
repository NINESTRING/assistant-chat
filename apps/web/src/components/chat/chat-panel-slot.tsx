'use client';

import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { useChatPanel } from './chat-context';
import { ChatPanel } from './chat-panel';

/**
 * 대화 패널 자리. 데스크톱에서는 본문 옆 오른쪽 칸(본문을 덮지 않는다), 폰에서는 전체 화면 시트.
 * 시트가 아래 입력(AskBar)을 덮으므로 패널은 어느 쪽이든 자기 입력을 가진다. 닫으면 패널이 내려가 답변 중이면 끊긴다.
 */
export function ChatPanelSlot() {
  const { open, close } = useChatPanel();
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && close()}>
        <SheetContent side="right" showCloseButton={false} className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none">
          <PanelHeader inSheet onClose={close} />
          <ChatPanel />
        </SheetContent>
      </Sheet>
    );
  }

  if (!open) return null;
  return (
    <aside aria-label="비서와 대화" className="flex h-full w-[400px] shrink-0 flex-col border-l bg-background">
      <PanelHeader onClose={close} />
      <ChatPanel />
    </aside>
  );
}

function PanelHeader({ inSheet = false, onClose }: { inSheet?: boolean; onClose: () => void }) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between border-b px-3">
      {/* 시트 안에서는 SheetTitle이어야 대화상자의 이름이 된다. */}
      {inSheet ? (
        <SheetTitle className="text-sm font-medium">비서와 대화</SheetTitle>
      ) : (
        <h2 className="text-sm font-medium">비서와 대화</h2>
      )}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="닫기" onClick={onClose}>
        <XIcon />
      </Button>
    </div>
  );
}
