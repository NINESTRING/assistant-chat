'use client';

import { Trash2Icon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { useChatPanel } from './chat/chat-context';

/**
 * 대화 기록 한 줄. 누르면 오른쪽 패널에서 그 대화를 연다. 제목은 텍스트로만 그린다.
 * 삭제는 확인을 받고 `DELETE`한 뒤 목록(서버 컴포넌트)을 다시 그린다. 미리 지워 보이지 않는다. 답변 중인 대화는 지울 수 없다.
 */
export function ConversationItem({ id, title }: { id: string; title: string }) {
  const { open, conversationId, busy, openConversation, forgetConversation } = useChatPanel();
  // 답변 중인 대화는 지우지 못한다: 지우면 패널이 그 대화를 비우며 답변을 끊는다.
  const answering = busy && conversationId === id;
  const { setOpenMobile } = useSidebar();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (!window.confirm('이 대화를 삭제할까요?')) return;
    setDeleting(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(`delete failed with ${response.status}`);
      forgetConversation(id);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setDeleting(false);
    }
  }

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
      <SidebarMenuAction type="button" showOnHover aria-label={`${title} 삭제`} disabled={deleting || answering} onClick={() => void remove()}>
        <Trash2Icon />
      </SidebarMenuAction>
      {failed && (
        <p role="alert" className="px-2 pb-1 text-xs text-destructive">
          삭제하지 못했습니다.
        </p>
      )}
    </SidebarMenuItem>
  );
}
