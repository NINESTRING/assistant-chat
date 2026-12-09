// 대화 패널 테스트가 함께 쓰는 도구(테스트 파일만 import한다). 진짜 useChat에 줄 가짜 서버 응답을 만든다.
import { createUIMessageStream, createUIMessageStreamResponse, type UIMessageChunk } from 'ai';
import { act, waitFor } from '@testing-library/react';
import { expect, type Mock } from 'vitest';
import type { ConversationDetail, StoredMessage } from '@/lib/api-types';

export function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

/** apps/api가 `toUIMessageStreamResponse`로 보내는 것과 같은 UI 메시지 스트림(SSE). `ai` 패키지가 만든다. */
export function sse(script: (write: (chunk: UIMessageChunk) => void) => Promise<void> | void): Response {
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({ execute: async ({ writer }) => script((chunk) => writer.write(chunk)) }),
  });
}

export function textChunks(text: string, id = 't1'): UIMessageChunk[] {
  return [
    { type: 'text-start', id },
    { type: 'text-delta', id, delta: text },
    { type: 'text-end', id },
  ];
}

export function detail(id: string, messages: StoredMessage[] = []): ConversationDetail {
  const at = '2026-12-09T00:00:00.000Z';
  return { id, ownerId: 'o', title: '대화', answeringUntil: null, createdAt: at, updatedAt: at, messages };
}

/**
 * refresh가 한 번 불리기를 기다린 뒤, 턴이 다 끝나도록 잠시 더 흘려 보내고 다시 센다: 늦게 오는 두 번째 호출도 잡는다.
 */
export async function expectRefreshedOnce(refresh: Mock) {
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  expect(refresh).toHaveBeenCalledTimes(1);
}
