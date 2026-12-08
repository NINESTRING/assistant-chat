import { Injectable } from '@nestjs/common';
import { AgentFunction, type AgentFunctionContext } from '@nestjs/ai';
import { CurrentUser } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import { z } from 'zod';
import { DiaryService } from './diary.service.js';

export const day = z.iso.date().describe('A calendar day as YYYY-MM-DD, such as 2026-11-03');
const content = z
  .string()
  .trim()
  .min(1)
  .max(5000)
  .describe("What the user did, in the user's own words. Do not summarize or rewrite it");
const tags = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .describe(
    'Short words to find the entry by later, in Korean: the places, people and activities in it, with the common words for them that the text does not use, such as ["미용실", "머리", "커트"] for "머리 잘랐다"',
  );

const writeDiarySchema = z.object({
  date: day.describe("The day it happened, as YYYY-MM-DD. Work out 오늘, 어제 and the like from today's date"),
  content,
  tags,
});

export const searchDiarySchema = z.object({
  keywords: z
    .array(z.string().trim().min(1).max(40))
    .min(1)
    .max(20)
    .optional()
    .describe(
      'Words to look for: an entry matches when its text or tags contain any of them. Pass the word the user used and its synonyms and related words, such as ["미용실", "헤어", "머리", "커트", "펌", "염색"]. Leave it out to list every entry in the range',
    ),
  from: day.optional().describe('The first day to include, as YYYY-MM-DD'),
  to: day.optional().describe('The last day to include, as YYYY-MM-DD'),
  limit: z.number().int().min(1).max(100).default(20).describe('How many entries to return, newest first'),
});

// The id column's integer range.
const entryId = z.number().int().min(1).max(2_147_483_647).describe('The id search-diary returned for the entry');

const updateDiaryEntrySchema = z
  .object({
    id: entryId,
    date: day.optional(),
    content: content.optional(),
    tags: tags.optional().describe('The new tags, replacing all of the old ones'),
  })
  .refine(({ id: _id, ...changes }) => Object.values(changes).some((value) => value !== undefined), {
    message: 'Pass at least one field to change besides id',
  });

const deleteDiaryEntrySchema = z.object({ id: entryId });


// Global guards run on agent function calls too, and the throttler's would count every tool call of every
// user as one client: the chat route is limited per user instead.
@SkipThrottle({ default: true, chat: true })
@Injectable()
export class DiaryTools {
  constructor(private readonly diary: DiaryService) {}

  @AgentFunction({
    name: 'write-diary',
    description:
      'Store what the user did on a day, when they tell you about their day. One call per day: put everything they did that day in one entry. Returns the stored entry',
    inputSchema: writeDiarySchema,
  })
  write(input: z.infer<typeof writeDiarySchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.diary.write(ownerId, input);
  }

  @AgentFunction({
    name: 'search-diary',
    description:
      'Find diary entries, newest first. For "when did I last ..." questions, pass the activity and its synonyms as keywords and answer from the newest match, with its date. For "what did I do last week", pass only the day range',
    inputSchema: searchDiarySchema,
  })
  async search(input: z.infer<typeof searchDiarySchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return { entries: await this.diary.search(ownerId, input) };
  }

  @AgentFunction({
    name: 'update-diary-entry',
    description:
      'Correct one diary entry: pass its id from search-diary and only the fields to change. To add to a day already written, pass its whole content with the addition. Returns the entry as it is now',
    inputSchema: updateDiaryEntrySchema,
  })
  update(
    { id, ...changes }: z.infer<typeof updateDiaryEntrySchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    return this.diary.update(ownerId, id, changes);
  }

  @AgentFunction({
    name: 'delete-diary-entry',
    description: 'Delete one diary entry: pass its id from search-diary. Returns the deleted entry',
    inputSchema: deleteDiaryEntrySchema,
  })
  delete({ id }: z.infer<typeof deleteDiaryEntrySchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.diary.delete(ownerId, id);
  }
}
