import type { UIMessage } from 'ai';
import type { ConversationDetail, MessagePart, StoredMessage } from '@/lib/api-types';

/**
 * 패널의 메시지. AI SDK의 UIMessage에 데이터 part 하나를 더한다: `data-interrupted`는 중간에 끊긴 답변의 표시다
 * (apps/api가 그 턴 끝에 저장하는 안내 문구를 말풍선 대신 이것으로 보인다).
 */
export type ChatMessage = UIMessage<never, { interrupted: null }>;
type ChatPart = ChatMessage['parts'][number];

/** apps/api `src/chat/turn-log.ts`의 `INTERRUPTED_NOTE`와 같은 문구. 끊긴 턴 끝에 assistant 텍스트로 저장된다. */
export const INTERRUPTED_NOTE = '(이 답변은 중간에 끊겼습니다. 위 작업은 이미 실행되었으니 다시 실행하지 마세요.)';

/**
 * 결과 없이 끝난 Tool 호출(답변이 끊겨 결과가 저장되지 않음)에 붙이는 표시. part의 `toolMetadata`에 둔다: apps/api는
 * 이 필드를 보내지 않으므로 스트림이나 진짜 Tool 오류 문구와 겹치지 않는다. 화면은 이것을 "… 중단"으로 보인다.
 */
const NO_RESULT_KEY = 'assistant-chat:no-result';

/** history가 결과 없는 호출로 표시한 Tool part인가. */
export function hasNoResult(part: ChatPart): boolean {
  return 'toolMetadata' in part && part.toolMetadata?.[NO_RESULT_KEY] === true;
}

interface ToolCallPart {
  type: 'tool-call';
  toolCallId: string;
  toolName: string;
  input?: unknown;
}

interface ToolResultPart {
  type: 'tool-result';
  toolCallId: string;
  toolName: string;
  output?: { type?: unknown; value?: unknown };
}

const isText = (part: MessagePart): part is MessagePart & { type: 'text'; text: string } =>
  part.type === 'text' && typeof part.text === 'string';

const isToolCall = (part: MessagePart): part is MessagePart & ToolCallPart =>
  part.type === 'tool-call' && typeof part.toolCallId === 'string' && typeof part.toolName === 'string';

const isToolResult = (part: MessagePart): part is MessagePart & ToolResultPart =>
  part.type === 'tool-result' && typeof part.toolCallId === 'string';

function partsOf(message: StoredMessage): MessagePart[] {
  if (typeof message.content === 'string') return [{ type: 'text', text: message.content }];
  return Array.isArray(message.content) ? message.content : [];
}

/** 쌓는 중인 assistant 메시지. Tool part는 결과가 오면 자리에서 바꾼다. */
interface Draft {
  id: string;
  parts: ChatPart[];
  calls: Map<string, { index: number; name: string; input: unknown }>;
}

function finish(draft: Draft): ChatMessage {
  // 결과가 끝내 오지 않은 호출은 도는 중으로 남기지 않는다: 끝난 오류 상태로 바꾼다.
  for (const [toolCallId, call] of draft.calls) {
    draft.parts[call.index] = {
      type: `tool-${call.name}`,
      toolCallId,
      state: 'output-error',
      input: call.input,
      errorText: '',
      toolMetadata: { [NO_RESULT_KEY]: true },
    };
  }
  return { id: draft.id, role: 'assistant', parts: draft.parts };
}

function applyResult(draft: Draft, result: ToolResultPart) {
  const call = draft.calls.get(result.toolCallId);
  if (!call) return;
  draft.calls.delete(result.toolCallId);
  const output = result.output ?? {};
  const base = { type: `tool-${call.name}` as const, toolCallId: result.toolCallId, input: call.input };
  // ModelMessage의 Tool 결과: text/json은 성공, error-text/error-json/execution-denied는 실패.
  if (output.type === 'text' || output.type === 'json' || output.type === 'content') {
    draft.parts[call.index] = { ...base, state: 'output-available', output: output.value };
  } else {
    const errorText = typeof output.value === 'string' ? output.value : JSON.stringify(output.value ?? null);
    draft.parts[call.index] = { ...base, state: 'output-error', errorText };
  }
}

/**
 * `GET /api/conversations/:id`의 저장된 메시지(AI SDK ModelMessage)를 `useChat`이 스트림으로 만드는 모양으로 바꾼다.
 * 한 턴의 assistant·tool 메시지들은 assistant 메시지 하나가 되고, Tool 호출은 결과와 짝지어 `tool-<name>` part가 된다.
 * 모르는 part와 system 메시지는 건너뛴다. id는 저장 순서에서 만든다(`h-<첫 메시지의 index>`).
 */
export function toUIMessages(detail: ConversationDetail): ChatMessage[] {
  const result: ChatMessage[] = [];
  let draft: Draft | null = null;
  const flush = () => {
    if (draft) result.push(finish(draft));
    draft = null;
  };

  detail.messages.forEach((message, index) => {
    if (message.role === 'user') {
      flush();
      const parts = partsOf(message)
        .filter(isText)
        .map((part): ChatPart => ({ type: 'text', text: part.text }));
      result.push({ id: `h-${index}`, role: 'user', parts });
      return;
    }
    if (message.role === 'assistant') {
      const current: Draft = (draft ??= { id: `h-${index}`, parts: [], calls: new Map() });
      for (const part of partsOf(message)) {
        if (isText(part)) {
          if (part.text.startsWith(INTERRUPTED_NOTE)) {
            current.parts.push({ type: 'data-interrupted', data: null });
          } else if (part.text !== '') {
            current.parts.push({ type: 'text', text: part.text });
          }
        } else if (isToolCall(part)) {
          current.calls.set(part.toolCallId, { index: current.parts.length, name: part.toolName, input: part.input ?? {} });
          // 자리만 잡아 둔다: 결과가 오면 applyResult가, 끝까지 안 오면 finish가 바꾼다.
          current.parts.push({ type: `tool-${part.toolName}`, toolCallId: part.toolCallId, state: 'input-available', input: part.input ?? {} });
        }
      }
      return;
    }
    if (message.role === 'tool' && draft) {
      for (const part of partsOf(message)) if (isToolResult(part)) applyResult(draft, part);
    }
  });
  flush();
  return result;
}
