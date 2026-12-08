import { Injectable, Logger } from '@nestjs/common';
import { AiModelError, AiService } from '@nestjs/ai';
import type { ModelMessage } from 'ai';
import { ANSWER_TIMEOUT_MS, ConversationsService } from './conversations.service.js';
import { buildInstructions } from './instructions.js';
import { describeError } from './safe-error.js';
import { ALL_TOOLS } from './tools.js';
import { attachTurnLog } from './turn-log.js';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly ai: AiService,
    private readonly conversationsService: ConversationsService,
  ) {}

  /** Streams the answer to `text` as the AI SDK's UI message stream, and saves the turn once it's complete. */
  async answer(ownerId: string, conversationId: string, text: string, request: unknown): Promise<Response> {
    // The owner's check: from here on, the conversation is known to be theirs, and claimed by this answer.
    await this.conversationsService.claim(ownerId, conversationId);
    try {
      return await this.stream(ownerId, conversationId, text, request);
    } catch (error) {
      await this.release(ownerId, conversationId);
      throw error;
    }
  }

  /**
   * Saves the turn, or frees the conversation when that fails. The tutorial only logs the failure, which leaves the
   * conversation claimed, answering 409, until the claim runs out (ANSWER_TIMEOUT_MS): the turn is lost either way,
   * and the user must be able to send it again at once.
   */
  private async saveTurn(ownerId: string, conversationId: string, turn: ModelMessage[]): Promise<void> {
    try {
      await this.conversationsService.saveTurn(ownerId, conversationId, turn);
    } catch (error) {
      // Kind and code only: the failed insert's message and cause carry the turn's text.
      this.logger.error(`Could not save the turn of ${conversationId}: ${describeError(error)}`);
      await this.release(ownerId, conversationId);
    }
  }

  /** Frees the conversation. Never rejects: a claim that can't be freed runs out by itself. */
  private async release(ownerId: string, conversationId: string): Promise<void> {
    try {
      await this.conversationsService.release(ownerId, conversationId);
    } catch (error) {
      this.logger.error(`Could not free ${conversationId}: ${describeError(error)}`);
    }
  }

  private async stream(ownerId: string, conversationId: string, text: string, request: unknown): Promise<Response> {
    const question: ModelMessage = { role: 'user', content: text };
    const history = await this.conversationsService.history(ownerId, conversationId);
    // TurnLogInterceptor records each agent function call of this answer here, as it ends: the request is the one
    // `caller` hands the calls.
    const log = attachTurnLog(request);
    const answer = this.ai.streamText({
      label: 'chat',
      // Built per message: "today" moves on, in Korea.
      instructions: buildInstructions(new Date()),
      messages: [...history, question],
      tools: ALL_TOOLS,
      // The agent functions run as the user who sent the request.
      caller: { request },
      abortSignal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
    });

    // When the call ends, the whole turn is saved. When it fails or is cancelled, what its tools did is: the tools that
    // write (add-schedule, write-diary) have no key to dedupe on, and a message sent again would run them again. With
    // no tool run, nothing is. Never rejects.
    const settled = answer.responseMessages.then(
      (added) => this.saveTurn(ownerId, conversationId, [question, ...added]),
      // The log is read now: a call that ends after this isn't kept (see TurnLogInterceptor).
      () =>
        log.size > 0
          ? this.saveTurn(ownerId, conversationId, [question, ...log.toMessages()])
          : this.release(ownerId, conversationId),
    );

    const response = answer.toUIMessageStreamResponse({
      errorText: (error) =>
        error instanceof AiModelError ? '비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.' : '문제가 생겼습니다.',
    });
    // The stream ends once the turn is saved, so the client's next message finds it in the history.
    const body = response.body!.pipeThrough(new TransformStream({ flush: () => settled }));
    return new Response(body, response);
  }
}
