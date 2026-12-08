import type { JSONValue, ModelMessage, ToolResultPart } from 'ai';

/** One agent function call that ran to its end in an answer: what it returned, or the error the model read. */
export interface ToolRecord {
  toolCallId: string;
  toolName: string;
  input: unknown;
  /** What the model read of its result, as JSON (`undefined` when it failed). */
  output?: unknown;
  /** The error text the model read, when it failed. */
  error?: string;
}

/** Ends a turn that was cut short after its tools ran, so the model doesn't run them again when asked again. */
export const INTERRUPTED_NOTE = '(이 답변은 중간에 끊겼습니다. 위 작업은 이미 실행되었으니 다시 실행하지 마세요.)';

/**
 * The agent function calls of one answer, in the order they ended, kept so that an answer that fails or is cancelled
 * after its tools have written something leaves a record of them in the conversation. A call still running when the
 * answer ends is not here, nor one that never ends.
 */
export class TurnLog {
  private readonly records: ToolRecord[] = [];

  record(entry: ToolRecord): void {
    this.records.push(entry);
  }

  get size(): number {
    return this.records.length;
  }

  /** 실행이 끝난 호출들을 모델 메시지로: assistant(tool-call들), tool(tool-result들), 그리고 중단을 알리는 assistant 텍스트. 비어 있으면 []. */
  toMessages(): ModelMessage[] {
    if (this.records.length === 0) {
      return [];
    }
    return [
      {
        role: 'assistant',
        content: this.records.map(({ toolCallId, toolName, input }) => ({ type: 'tool-call', toolCallId, toolName, input })),
      },
      {
        role: 'tool',
        content: this.records.map(({ toolCallId, toolName, output, error }) => ({
          type: 'tool-result',
          toolCallId,
          toolName,
          output: toResultOutput(output, error),
        })),
      },
      { role: 'assistant', content: INTERRUPTED_NOTE },
    ];
  }
}

/** As the AI SDK turns a tool's result into the model's (`createToolModelOutput`): text, JSON, or the error text. */
function toResultOutput(output: unknown, error: string | undefined): ToolResultPart['output'] {
  if (error !== undefined) {
    return { type: 'error-text', value: error };
  }
  if (typeof output === 'string') {
    return { type: 'text', value: output };
  }
  return { type: 'json', value: (output ?? null) as JSONValue };
}

/**
 * The log of each request's answer. Kept beside the request, not on it: nothing another part of the app reads from the
 * request changes, and the log goes when the request does. One request is one answer, so one request's log never
 * receives another request's calls.
 */
const logs = new WeakMap<object, TurnLog>();

/** 요청 객체에 로그를 붙이고 꺼낸다. A new, empty log each time. */
export function attachTurnLog(request: unknown): TurnLog {
  if (typeof request !== 'object' || request === null) {
    throw new TypeError('attachTurnLog(): the request must be an object');
  }
  const log = new TurnLog();
  logs.set(request, log);
  return log;
}

export function turnLogOf(request: unknown): TurnLog | undefined {
  return typeof request === 'object' && request !== null ? logs.get(request) : undefined;
}
