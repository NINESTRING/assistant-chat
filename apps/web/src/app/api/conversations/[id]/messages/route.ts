import { forwardConversation } from '@/lib/bff';

// 답은 서버 전송 이벤트 스트림이다. 응답 본문을 그대로 흘려보내고, 브라우저가 끊으면 API 요청도 끊는다.
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return forwardConversation(request, params, '/messages', { stream: true });
}
