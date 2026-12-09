import { DefaultChatTransport, type UIMessageChunk } from 'ai';
import { ChatStreamError, chatHttpErrorFrom } from './chat-error';
import type { ChatMessage } from './history';

/** 2xx가 아니면 `ChatHttpError`를 던지는 fetch. 상태와 `Retry-After-chat`만 읽고 본문은 읽지 않는다. */
export async function chatFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw chatHttpErrorFrom(response);
  }
  return response;
}

/**
 * 같은 출처 BFF `POST /api/conversations/:id/messages`로 새 메시지의 텍스트만 보낸다(튜토리얼의 "In the browser"와 같은
 * 모양). 지난 메시지는 서버가 가진다. 대화 id는 보낼 때마다 읽는다: 새 대화는 첫 전송 직전에 `adopt`로 id를 받는다.
 */
export class ConversationTransport extends DefaultChatTransport<ChatMessage> {
  #conversationId: string | null;

  constructor(conversationId: string | null) {
    super({
      fetch: chatFetch,
      prepareSendMessagesRequest: ({ messages }) => {
        const id = this.#conversationId;
        if (id === null) throw new Error('conversation id is not set');
        const last = messages.at(-1);
        const text = (last?.parts ?? [])
          .filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join('');
        return { api: `/api/conversations/${encodeURIComponent(id)}/messages`, body: { text } };
      },
    });
    this.#conversationId = conversationId;
  }

  get conversationId(): string | null {
    return this.#conversationId;
  }

  adopt(conversationId: string): void {
    this.#conversationId = conversationId;
  }

  /**
   * 스트림 안의 `error` 청크를 `ChatStreamError`로 바꿔 스트림을 끝낸다. AI SDK는 이 청크를 평범한 `Error`로 만들어
   * 다른 오류와 구별할 수 없다: 서버가 고른 문구만 그대로 보이고, 나머지 오류의 내용은 보이지 않기 위해서다.
   */
  protected processResponseStream(stream: ReadableStream<Uint8Array<ArrayBufferLike>>): ReadableStream<UIMessageChunk> {
    return super.processResponseStream(stream).pipeThrough(
      new TransformStream<UIMessageChunk, UIMessageChunk>({
        transform(chunk, controller) {
          if (chunk.type === 'error') controller.error(new ChatStreamError(chunk.errorText));
          else controller.enqueue(chunk);
        },
      }),
    );
  }
}
