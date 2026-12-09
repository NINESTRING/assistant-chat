import { AppSidebar } from '@/components/app-sidebar';
import { AskBar } from '@/components/ask-bar';
import { ChatProvider } from '@/components/chat/chat-context';
import { ChatPanelSlot } from '@/components/chat/chat-panel-slot';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';

// 로그인 검사는 proxy가 한다. 이 레이아웃은 사이드바, 본문, 아래 입력, 오른쪽 대화 패널 자리를 놓는다.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ChatProvider>
      <SidebarProvider>
        <AppSidebar />
        {/* 화면 높이에 고정하고 본문만 스크롤한다: 아래 입력과 오른쪽 패널이 제자리에 남는다. */}
        <SidebarInset className="h-svh overflow-hidden">
          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <header className="flex h-12 shrink-0 items-center border-b px-2 md:hidden">
                <SidebarTrigger aria-label="메뉴 열기" />
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
              <AskBar />
            </div>
            <ChatPanelSlot />
          </div>
        </SidebarInset>
      </SidebarProvider>
    </ChatProvider>
  );
}
