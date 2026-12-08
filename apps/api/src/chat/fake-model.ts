import { FakeModel } from '@nestjs/ai/testing';

/**
 * A scripted model, for development without an API key. A message that mentions 일정 lists the user's
 * appointments with the real list-schedules tool, and answers how many there are; any other message is echoed.
 */
export function createFakeModel() {
  return new FakeModel((call) => {
    const message = call.lastUserMessage ?? '';
    if (!message.includes('일정')) {
      return { text: `(fake) ${message}`, chunkDelay: 40 };
    }
    if (call.toolResults.length === 0) {
      return { toolCalls: [{ name: 'list-schedules', input: {} }] };
    }
    const output = call.toolResults[0].output as { schedules?: unknown };
    if (!Array.isArray(output?.schedules)) {
      return { text: `(fake) 일정을 불러오지 못했다: ${JSON.stringify(output)}`, chunkDelay: 40 };
    }
    return { text: `(fake) 일정 ${output.schedules.length}건`, chunkDelay: 40 };
  });
}
