import { Suspense } from 'react';
import { LogOutIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { ConversationList } from './conversation-list';
import { NavMenu } from './nav-menu';

export function AppSidebar() {
  return (
    <Sidebar>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <NavMenu />
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>대화 기록</SidebarGroupLabel>
          <SidebarGroupContent>
            {/* 대화 목록을 기다리는 동안에도 본문은 먼저 그려진다. */}
            <Suspense fallback={<ConversationListSkeleton />}>
              <ConversationList />
            </Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            {/* 같은 출처 폼 POST라 브라우저가 Origin을 붙이고, /auth/logout이 그것을 확인한다. */}
            <form action="/auth/logout" method="post">
              <SidebarMenuButton type="submit">
                <LogOutIcon />
                <span>로그아웃</span>
              </SidebarMenuButton>
            </form>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function ConversationListSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-2 py-1" aria-hidden>
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-4 w-3/5" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  );
}
