import type { ModelMessage } from 'ai';
import { bigint, index, integer, jsonb, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * This project's own tables, the only ones drizzle.config.ts generates migrations for. They live in the
 * `chat` schema so they can't collide with the tables in `public`, which assistant-mcp owns and migrates.
 *
 * `.existing()`: no `CREATE SCHEMA "chat"` in the generated migrations. The migrator creates the schema itself,
 * because the migration log (MIGRATIONS below) lives in it: it runs `CREATE SCHEMA IF NOT EXISTS "chat"` before
 * the first migration (drizzle-orm 1.0.0-rc.6, up-migrations/pg-program.js:95). A plain `CREATE SCHEMA "chat"`
 * in the migration would then fail with 42P06 (schema already exists).
 */
export const chat = pgSchema('chat').existing();

/**
 * Where `migrate()` records the chat migrations it applied. Not drizzle's default (`drizzle.__drizzle_migrations`):
 * assistant-mcp records its own migrations there, and each project would take the other's for its own.
 * drizzle.config.ts names the same table, as `migrations: { schema, table }`.
 */
export const MIGRATIONS = { migrationsSchema: 'chat', migrationsTable: '__migrations' } as const;

const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const conversations = chat.table(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // The identity provider's `sub`, as in the domain tables: there is no users table to reference.
    ownerId: text('owner_id').notNull(),
    title: text('title').notNull(),
    // Set while an answer is being written: one answer at a time per conversation.
    answeringUntil: at('answering_until'),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (table) => [index('conversations_owner_id_updated_at_idx').on(table.ownerId, table.updatedAt)],
);

export const messages = chat.table(
  'messages',
  {
    // Increasing, so the messages of a turn keep the order they were inserted in.
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    // A message as the model reads it: the user's text, the model's answer and tool calls, or the tools' results.
    content: jsonb('content').$type<ModelMessage>().notNull(),
    // An estimate of its size in tokens, which the history is trimmed by.
    tokens: integer('tokens').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (table) => [index('messages_conversation_id_id_idx').on(table.conversationId, table.id)],
);

export type Conversation = typeof conversations.$inferSelect;
