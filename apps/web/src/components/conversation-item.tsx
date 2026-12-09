'use client';

import { SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { useChatPanel } from './chat/chat-context';

/** 대화 기록 한 줄. 누르면 오른쪽 패널에서 그 대화를 연다. 제목은 텍스트로만 그린다. */
export function ConversationItem({ id, title }: { id: string; title: string }) {
  const { open, conversationId, openConversation } = useChatPanel();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        title={title}
        isActive={open && conversationId === id}
        onClick={() => {
          openConversation(id);
          setOpenMobile(false);
        }}
      >
        <span>{title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
