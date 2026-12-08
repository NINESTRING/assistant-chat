import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { ModelMessage } from 'ai';
import { and, asc, desc, eq, exists, isNull, lt, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { conversations, messages, type Conversation } from '../database/chat.schema.js';
import { stripNul } from './sanitize.js';

/**
 * The most an answer may take, tools included: then its call is aborted, and the conversation freed.
 * The tutorial's 120,000 is too short: storing a 200-line statement is five model calls.
 */
export const ANSWER_TIMEOUT_MS = 300_000;
/** A claim outlives its answer, so only a process that died mid-answer leaves one behind. */
const CLAIM_SECONDS = ANSWER_TIMEOUT_MS / 1000 + 30;
/**
 * The history sent to the model, at most, in estimated tokens.
 * The tutorial's 8,000 is too few: one 30,000-character message is an estimated 7,500 tokens.
 */
const HISTORY_BUDGET = 20_000;

/** About four characters per token, for English text and JSON: an estimate, not the model's count. */
const estimateTokens = (message: ModelMessage) => Math.ceil(JSON.stringify(message.content).length / 4);

@Injectable()
export class ConversationsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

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
    if (!conversation) {
      notFound();
    }
    const rows = await this.db
      .select({ content: messages.content, createdAt: messages.createdAt })
      .from(messages)
      .where(this.ownedMessages(ownerId, id))
      .orderBy(asc(messages.id));
    return { ...conversation, messages: rows.map(({ content, createdAt }) => ({ ...content, createdAt })) };
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(conversations)
      .where(this.owned(ownerId, id))
      .returning({ id: conversations.id });
    if (deleted.length === 0) {
      notFound();
    }
  }

  /** Marks the conversation as answering, or throws: 404 if it isn't the owner's, 409 while another answer runs. */
  async claim(ownerId: string, id: string): Promise<void> {
    // One conditional statement: of two messages sent at once, one claims the conversation.
    const claimed = await this.db
      .update(conversations)
      .set({ answeringUntil: sql`now() + make_interval(secs => ${CLAIM_SECONDS})` })
      .where(
        and(
          this.owned(ownerId, id),
          // A claim past its time was left by a process that died mid-answer.
          or(isNull(conversations.answeringUntil), lt(conversations.answeringUntil, sql`now()`)),
        ),
      )
      .returning({ id: conversations.id });
    if (claimed.length === 0) {
      const [exists] = await this.db.select({ id: conversations.id }).from(conversations).where(this.owned(ownerId, id));
      if (!exists) {
        notFound();
      }
      throw new ConflictException('이 대화에서 아직 답변 중입니다');
    }
  }

  /** The latest messages of the owner's conversation that fit the budget, starting at a question of the user. */
  async history(ownerId: string, id: string): Promise<ModelMessage[]> {
    const rows = await this.db
      .select({ content: messages.content, tokens: messages.tokens })
      .from(messages)
      .where(this.ownedMessages(ownerId, id))
      .orderBy(desc(messages.id))
      .limit(200);
    const kept: ModelMessage[] = [];
    let total = 0;
    for (const { content, tokens } of rows) {
      if (total + tokens > HISTORY_BUDGET) {
        break;
      }
      total += tokens;
      kept.push(content);
    }
    // Cut at a user message: a tool result whose tool call was trimmed away is refused by providers.
    while (kept.length > 0 && kept[kept.length - 1].role !== 'user') {
      kept.pop();
    }
    return kept.reverse();
  }

  /**
   * Saves a whole turn, the question and everything the call added, and frees the owner's conversation. Throws, and
   * saves nothing, when the conversation isn't the owner's. Every turn goes through here: an answer's, and the tool
   * calls of one cut short (`TurnLog`).
   */
  async saveTurn(ownerId: string, id: string, turn: ModelMessage[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      // The owned update first: it also locks the conversation's row until the turn is in. When it matches no row,
      // throwing rolls the transaction back before any message is written. (An `INSERT … SELECT … WHERE EXISTS`
      // would check the owner too, but the turn would then be a statement that silently inserts nothing.)
      const freed = await tx
        .update(conversations)
        .set({ answeringUntil: null, updatedAt: new Date() })
        .where(this.owned(ownerId, id))
        .returning({ id: conversations.id });
      if (freed.length === 0) {
        notFound();
      }
      // One statement for the turn: its messages are stored together, in order, or not at all. Without its NULs, which
      // jsonb refuses: a model's answer or a tool's result may hold one, and the turn, with the writes its tools made,
      // would be lost.
      await tx
        .insert(messages)
        .values(stripNul(turn).map((content) => ({ conversationId: id, content, tokens: estimateTokens(content) })));
    });
  }

  /** Frees the owner's conversation after an answer that failed or was cancelled. Nothing of the turn is kept. */
  async release(ownerId: string, id: string): Promise<void> {
    await this.db.update(conversations).set({ answeringUntil: null }).where(this.owned(ownerId, id));
  }

  private owned(ownerId: string, id: string) {
    return and(eq(conversations.id, id), eq(conversations.ownerId, ownerId));
  }

  /** The messages of the conversation `id`, if it is the owner's. */
  private ownedMessages(ownerId: string, id: string) {
    return and(
      eq(messages.conversationId, id),
      exists(this.db.select({ id: conversations.id }).from(conversations).where(this.owned(ownerId, id))),
    );
  }
}

function notFound(): never {
  throw new NotFoundException('대화를 찾을 수 없습니다');
}
