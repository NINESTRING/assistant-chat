import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import { WorkoutsService } from './workouts.service.js';
import { listWorkoutsSchema, summarizeWorkoutsSchema } from './workouts.tools.js';

const fromBeforeTo = {
  check: ({ from, to }: { from?: string; to?: string }) => from === undefined || to === undefined || from <= to,
  params: { message: 'from cannot be after to', path: ['to'] },
};

// The tools' input schemas; a query string is text, so only the limit is coerced.
const listQuery = listWorkoutsSchema
  .extend({ limit: z.coerce.number().int().min(1).max(200).default(50) })
  .refine(fromBeforeTo.check, fromBeforeTo.params);
const summaryQuery = summarizeWorkoutsSchema.refine(fromBeforeTo.check, fromBeforeTo.params);

/** The dashboard's workout views: what the workout tools return, for the signed-in owner only. */
@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  @Get()
  list(@CurrentUser('id') ownerId: string, @Query({ schema: listQuery }) query: z.output<typeof listQuery>) {
    return this.workouts.list(ownerId, query);
  }

  @Get('summary')
  summary(@CurrentUser('id') ownerId: string, @Query({ schema: summaryQuery }) query: z.output<typeof summaryQuery>) {
    return this.workouts.summarize(ownerId, query);
  }

  @Get('records')
  records(@CurrentUser('id') ownerId: string) {
    return this.workouts.personalRecords(ownerId);
  }
}
