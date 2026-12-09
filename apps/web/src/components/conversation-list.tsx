import { apiGet } from '@/lib/api';
import type { Conversation } from '@/lib/api-types';
import { SidebarMenu } from '@/components/ui/sidebar';
import { ConversationItem } from './conversation-item';
import { Empty } from './empty';
import { LoadError } from './load-error';

/**
 * 사이드바의 대화 기록(서버 컴포넌트). 순서는 API가 준 그대로(최근 것부터). 못 불러오면 이 자리에만 오류를 보인다.
 * 클라이언트에는 id와 제목만 넘긴다.
 */
export async function ConversationList() {
  const result = await apiGet<Conversation[]>('/conversations');
  if (!result.ok) return <LoadError />;
  if (result.data.length === 0) return <Empty message="대화 기록이 없습니다" />;
  return (
    <SidebarMenu>
      {result.data.map((conversation) => (
        <ConversationItem key={conversation.id} id={conversation.id} title={conversation.title} />
      ))}
    </SidebarMenu>
  );
}
