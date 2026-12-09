'use client';

import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { useChatPanel } from './chat-context';

/**
 * 대화 패널 자리. 데스크톱에서는 본문 옆 오른쪽 칸(본문을 덮지 않는다), 폰에서는 전체 화면 시트.
 * 지금은 머리줄과 닫기만 있다: 메시지와 입력은 Task 9의 ChatPanel이 채운다.
 */
export function ChatPanelSlot() {
  const { open, close } = useChatPanel();
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={(next) => !next && close()}>
        <SheetContent side="right" showCloseButton={false} className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none">
          <PanelHeader inSheet onClose={close} />
        </SheetContent>
      </Sheet>
    );
  }

  if (!open) return null;
  return (
    <aside aria-label="비서와 대화" className="flex h-full w-[400px] shrink-0 flex-col border-l bg-background">
      <PanelHeader onClose={close} />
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
