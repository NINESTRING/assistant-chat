import { Injectable } from '@nestjs/common';
import { AgentFunction, type AgentFunctionContext } from '@nestjs/ai';
import { CurrentUser } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import { z } from 'zod';
import { CATEGORIES } from './categories.js';
import { shiftMonth, SpendingService } from './spending.service.js';

export const category = z.enum(CATEGORIES);
export const day = z.iso.date().describe('A calendar day as YYYY-MM-DD, such as 2026-11-03');
export const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .describe('A month as YYYY-MM, such as 2026-11');
const merchant = z.string().trim().min(1).max(200);

const transactionSchema = z.object({
  date: day,
  merchant: merchant.describe('The merchant exactly as the statement prints it, such as "스타벅스 강남점"'),
  // The database's integer range is larger; no card statement line is.
  amount: z
    .number()
    .int()
    .min(-1_000_000_000)
    .max(1_000_000_000)
    .describe('Won, without decimals: 4500 for a purchase, -4500 for its cancellation or a refund'),
  category: category.describe(
    'Your best category for the merchant. A merchant imported before keeps the category it already has',
  ),
  card: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .optional()
    .describe('A label for the card, such as "신한 1234": the issuer and the last four digits, never the full number'),
  approvalNo: z.string().trim().min(1).max(40).optional().describe('The approval number, when the statement has one'),
  memo: z.string().trim().max(200).optional().describe('Anything else worth keeping, such as "3개월 할부"'),
});

const importTransactionsSchema = z.object({
  transactions: z
    .array(transactionSchema)
    .min(1)
    .max(200)
    .describe('Every line of the statement, in its order. Call again with the next 200 for a longer one'),
});

export const searchTransactionsSchema = z.object({
  from: day.optional().describe('The first day to include, as YYYY-MM-DD'),
  to: day.optional().describe('The last day to include, as YYYY-MM-DD'),
  text: z.string().trim().min(1).max(100).optional().describe('Words to find in the merchant, such as "스타벅스"'),
  category: category.optional().describe('Only transactions in this category'),
  limit: z.number().int().min(1).max(200).default(50).describe('How many transactions to return, newest first'),
});

// The id column's integer range.
const transactionId = z
  .number()
  .int()
  .min(1)
  .max(2_147_483_647)
  .describe('The id search-transactions returned for the transaction');

const updateTransactionSchema = z
  .object({
    id: transactionId,
    date: day.optional(),
    merchant: merchant.optional().describe('The merchant as the statement prints it'),
    amount: transactionSchema.shape.amount.optional(),
    category: category
      .optional()
      .describe("This transaction's category: the merchant's other transactions and later imports keep theirs"),
    card: transactionSchema.shape.card.nullable().describe('The card label, or null to clear it'),
    memo: transactionSchema.shape.memo.nullable().describe('The memo, or null to clear it'),
  })
  .refine(({ id: _id, ...changes }) => Object.values(changes).some((value) => value !== undefined), {
    message: 'Pass at least one field to change besides id',
  });

const deleteTransactionSchema = z.object({ id: transactionId });


export const summarizeSpendingSchema = z.object({ month });

export const compareMonthsSchema = z.object({
  month,
  baseMonth: month.optional().describe('The month to compare with, as YYYY-MM. Leave it out for the month before'),
});

export const listRecurringSchema = z
  .object({
    months: z.number().int().min(3).max(24).default(6).describe('How many months to look at'),
    through: month
      .optional()
      .describe('The last month to look at, as YYYY-MM. Leave it out for the month of the newest transaction'),
    minMonths: z
      .number()
      .int()
      .min(2)
      .max(24)
      .default(3)
      .describe('In how many of those months a payment must appear to count as recurring'),
  })
  .refine(({ months, minMonths }) => minMonths <= months, {
    message: 'minMonths cannot be more than months',
  });

const setMerchantCategorySchema = z.object({
  merchant: merchant.describe('The merchant as it appears in the transactions'),
  category,
});

// Global guards run on agent function calls too, and the throttler's would count every tool call of every
// user as one client: the chat route is limited per user instead.
@SkipThrottle({ default: true, chat: true })
@Injectable()
export class SpendingTools {
  constructor(private readonly spending: SpendingService) {}

  @AgentFunction({
    name: 'import-transactions',
    description:
      "Store the lines of a card statement. Pass every line of the statement, including repeated ones: a line that is already stored is skipped, so importing the same statement again adds nothing. Returns how many were added and skipped, and the merchants whose category was replaced by the one they already had",
    inputSchema: importTransactionsSchema,
  })
  import(
    { transactions }: z.infer<typeof importTransactionsSchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    return this.spending.import(ownerId, transactions);
  }

  @AgentFunction({
    name: 'search-transactions',
    description:
      'List stored transactions by day range, merchant text and category, newest first. For totals use summarize-spending instead of adding these up',
    inputSchema: searchTransactionsSchema,
  })
  search(input: z.infer<typeof searchTransactionsSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.spending.search(ownerId, input);
  }

  @AgentFunction({
    name: 'update-transaction',
    description:
      "Correct one transaction that was stored wrong: pass its id from search-transactions and only the fields to change. Importing the same statement again neither adds the line back nor restores the old values. A changed merchant takes the category it is already filed under, else keeps this transaction's category. `category` changes this one transaction only, for a one-off exception: when a merchant is in the wrong category everywhere, call set-merchant-category instead, which refiles every transaction of the merchant, this one included. Returns the transaction as it is now",
    inputSchema: updateTransactionSchema,
  })
  update(
    { id, ...changes }: z.infer<typeof updateTransactionSchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    return this.spending.update(ownerId, id, changes);
  }

  @AgentFunction({
    name: 'delete-transaction',
    description:
      'Delete one stored transaction, such as a line that is not on any statement: pass its id from search-transactions. Importing a statement that has the line stores it again, so correct a line that is merely wrong with update-transaction instead. Returns the deleted transaction',
    inputSchema: deleteTransactionSchema,
  })
  delete({ id }: z.infer<typeof deleteTransactionSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.spending.delete(ownerId, id);
  }

  @AgentFunction({
    name: 'summarize-spending',
    description:
      "One month's spending: the total, the total and count of each category, and the ten merchants with the highest totals. Amounts are won; cancellations and refunds are already subtracted",
    inputSchema: summarizeSpendingSchema,
  })
  summarize({ month }: z.infer<typeof summarizeSpendingSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.spending.summarize(ownerId, month);
  }

  @AgentFunction({
    name: 'compare-months',
    description:
      'Compare a month with an earlier one, category by category, the largest increase first. `difference` is the month minus the base month, in won: positive means more was spent',
    inputSchema: compareMonthsSchema,
  })
  compare(
    { month, baseMonth }: z.infer<typeof compareMonthsSchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    return this.spending.compare(ownerId, month, baseMonth ?? shiftMonth(month, -1));
  }

  @AgentFunction({
    name: 'list-recurring',
    description:
      'Payments that repeat every month at the same amount, such as subscriptions: a merchant charged one amount in at least `minMonths` of the months looked at, and at most once in each of them. Bills whose amount changes from month to month are not included. Returns the months looked at and each payment with the months it was charged, the largest amount first',
    inputSchema: listRecurringSchema,
  })
  listRecurring(input: z.infer<typeof listRecurringSchema>, _ctx: AgentFunctionContext, @CurrentUser('id') ownerId: string) {
    return this.spending.listRecurring(ownerId, input);
  }

  @AgentFunction({
    name: 'set-merchant-category',
    description:
      'File a merchant under another category: its stored transactions are moved, and later imports use it. Call it when the user says a merchant is in the wrong category',
    inputSchema: setMerchantCategorySchema,
  })
  setMerchantCategory(
    { merchant, category }: z.infer<typeof setMerchantCategorySchema>,
    _ctx: AgentFunctionContext,
    @CurrentUser('id') ownerId: string,
  ) {
    return this.spending.setMerchantCategory(ownerId, merchant, category);
  }
}
