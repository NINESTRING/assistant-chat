import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { ModelMessage } from 'ai';
import { conversations, messages, type Conversation } from '../database/chat.schema.js';

// The tutorial's 120,000. A 200-line statement is stored in five model calls, so one answer can take longer.
export const ANSWER_TIMEOUT_MS = 300_000;
// A claim outlives its answer by this much, so a slow finish never loses it to the next message.
const CLAIM_MS = ANSWER_TIMEOUT_MS + 30_000;
// The tutorial's 8,000. A single 30,000-character message is an estimated 7,500 tokens, and must still fit.
export const HISTORY_BUDGET = 20_000;

/** About four characters to a token: close enough to trim a history by. */
const estimateTokens = (message: ModelMessage) => Math.ceil(JSON.stringify(message.content).length / 4);

@Injectable()
export class ConversationsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  /** The owner is always in the WHERE: another owner's conversation is simply not found. */
  private owned(ownerId: string, id: string) {
    return and(eq(conversations.id, id), eq(conversations.ownerId, ownerId));
  }

  async create(ownerId: string, title: string): Promise<Conversation> {
    const [conversation] = await this.db.insert(conversations).values({ ownerId, title }).returning();
    return conversation;
  }

  findAll(ownerId: string): Promise<Conversation[]> {
    return this.db
      .select()
      .from(conversations)
      .where(eq(conversations.ownerId, ownerId))
      .orderBy(desc(conversations.updatedAt))
      .limit(100);
  }

  async findOne(ownerId: string, id: string) {
    const [conversation] = await this.db.select().from(conversations).where(this.owned(ownerId, id));
    if (!conversation) throw new NotFoundException('대화를 찾을 수 없습니다');
    const rows = await this.db
      .select({ id: messages.id, content: messages.content, createdAt: messages.createdAt })
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(asc(messages.id));
    return { ...conversation, messages: rows };
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const deleted = await this.db.delete(conversations).where(this.owned(ownerId, id)).returning({ id: conversations.id });
    if (deleted.length === 0) throw new NotFoundException('대화를 찾을 수 없습니다');
  }

  /**
   * Takes the conversation for one answer, in a single conditional UPDATE: 409 while another answer is running.
   * A claim that has run out (the process died mid-answer) is taken over.
   */
  async claim(ownerId: string, id: string): Promise<void> {
    const claimed = await this.db
      .update(conversations)
      .set({ answeringUntil: new Date(Date.now() + CLAIM_MS) })
      .where(and(this.owned(ownerId, id), or(isNull(conversations.answeringUntil), lt(conversations.answeringUntil, sql`now()`))))
      .returning({ id: conversations.id });
    if (claimed.length > 0) return;
    const [exists] = await this.db.select({ id: conversations.id }).from(conversations).where(this.owned(ownerId, id));
    if (!exists) throw new NotFoundException('대화를 찾을 수 없습니다');
    throw new ConflictException('이 대화에서 아직 답변 중입니다');
  }

  /** The newest messages that fit HISTORY_BUDGET, oldest first, starting at a user message. */
  async history(ownerId: string, id: string): Promise<ModelMessage[]> {
    const rows = await this.db
      .select({ content: messages.content, tokens: messages.tokens })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(this.owned(ownerId, id))
      .orderBy(desc(messages.id));
    const kept: ModelMessage[] = [];
    let used = 0;
    for (const row of rows) {
      used += row.tokens;
      if (used > HISTORY_BUDGET && kept.length > 0) break;
      kept.push(row.content);
    }
    kept.reverse();
    // Providers refuse a tool result whose tool call was trimmed away: drop from the old end up to a user message.
    const firstUser = kept.findIndex((message) => message.role === 'user');
    return firstUser === -1 ? [] : kept.slice(firstUser);
  }

  /** Stores a whole turn and frees the conversation, in one transaction. */
  async saveTurn(ownerId: string, id: string, turn: ModelMessage[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(conversations)
        .set({ answeringUntil: null, updatedAt: new Date() })
        .where(this.owned(ownerId, id))
        .returning({ id: conversations.id });
      if (updated.length === 0) throw new NotFoundException('대화를 찾을 수 없습니다');
      if (turn.length > 0) {
        await tx
          .insert(messages)
          .values(turn.map((content) => ({ conversationId: id, content, tokens: estimateTokens(content) })));
      }
    });
  }

  /** Frees the conversation after an answer that failed or was cancelled, saving nothing. */
  async release(ownerId: string, id: string): Promise<void> {
    await this.db.update(conversations).set({ answeringUntil: null }).where(this.owned(ownerId, id));
  }
}
