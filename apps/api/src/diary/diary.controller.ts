import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import { DiaryService } from './diary.service.js';
import { searchDiarySchema } from './diary.tools.js';

// The tool's input schema, with the keywords as one comma-separated text and the limit as a number from text.
const keywords = z
  .string()
  .transform((text) => text.split(',').map((word) => word.trim()).filter(Boolean))
  .pipe(searchDiarySchema.shape.keywords.unwrap());

const diaryQuery = searchDiarySchema
  .extend({ keywords: keywords.optional(), limit: z.coerce.number().int().min(1).max(100).default(20) })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    message: 'from cannot be after to',
    path: ['to'],
  });

/** The dashboard's diary view: what search-diary returns, for the signed-in owner only. */
@Controller('diary')
export class DiaryController {
  constructor(private readonly diary: DiaryService) {}

  @Get()
  search(@CurrentUser('id') ownerId: string, @Query({ schema: diaryQuery }) query: z.output<typeof diaryQuery>) {
    return this.diary.search(ownerId, query);
  }
}
