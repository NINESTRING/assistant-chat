import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import { shiftMonth, SpendingService } from './spending.service.js';
import {
  compareMonthsSchema,
  listRecurringSchema,
  searchTransactionsSchema,
  summarizeSpendingSchema,
} from './spending.tools.js';

// The query schemas are the tools' input schemas; a query string is text, so only the numbers are coerced.
const transactionsQuery = searchTransactionsSchema
  .extend({ limit: z.coerce.number().int().min(1).max(200).default(50) })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    message: 'from cannot be after to',
    path: ['to'],
  });

const recurringQuery = z
  .object({
    ...listRecurringSchema.shape,
    months: z.coerce.number().int().min(3).max(24).default(6),
    minMonths: z.coerce.number().int().min(2).max(24).default(3),
  })
  .refine(({ months, minMonths }) => minMonths <= months, { message: 'minMonths cannot be more than months' });

/** The dashboard's spending views: what the spending tools return, for the signed-in owner only. */
@Controller('spending')
export class SpendingController {
  constructor(private readonly spending: SpendingService) {}

  @Get('summary')
  summary(@CurrentUser('id') ownerId: string, @Query({ schema: summarizeSpendingSchema }) { month }: z.output<typeof summarizeSpendingSchema>) {
    return this.spending.summarize(ownerId, month);
  }

  @Get('compare')
  compare(@CurrentUser('id') ownerId: string, @Query({ schema: compareMonthsSchema }) { month, baseMonth }: z.output<typeof compareMonthsSchema>) {
    return this.spending.compare(ownerId, month, baseMonth ?? shiftMonth(month, -1));
  }

  @Get('transactions')
  transactions(@CurrentUser('id') ownerId: string, @Query({ schema: transactionsQuery }) query: z.output<typeof transactionsQuery>) {
    return this.spending.search(ownerId, query);
  }

  @Get('recurring')
  recurring(@CurrentUser('id') ownerId: string, @Query({ schema: recurringQuery }) query: z.output<typeof recurringQuery>) {
    return this.spending.listRecurring(ownerId, query);
  }
}
