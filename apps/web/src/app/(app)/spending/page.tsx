import type { ReactNode } from 'react';
import { Empty } from '@/components/empty';
import { LoadError } from '@/components/load-error';
import { AnalyzeButton } from '@/components/spending/analyze-button';
import { CategoryChart } from '@/components/spending/category-chart';
import { CategoryTable } from '@/components/spending/category-table';
import { MerchantTable } from '@/components/spending/merchant-table';
import { MonthPicker } from '@/components/spending/month-picker';
import { RecurringList } from '@/components/spending/recurring-list';
import { SpendingTotal } from '@/components/spending/spending-total';
import { TRANSACTIONS_LIMIT, TransactionsFilter, TransactionsTable } from '@/components/spending/transactions-table';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api';
import type { Recurring, SpendingComparison, SpendingSummary, Transaction } from '@/lib/api-types';
import { kstMonth } from '@/lib/kst';
import { spendingParams, type SearchParams } from '@/lib/search-params';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

// 블록마다 따로 실패한다: 한 호출이 실패해도 나머지 블록은 그려진다.
export default async function SpendingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const now = new Date(); // 요청 때의 한국 시간 이번 달
  const params = spendingParams(await searchParams, now);
  const currentMonth = kstMonth(now);
  const { month, from, to, text, category } = params;
  const [comparison, summary, transactions, recurring] = await Promise.all([
    apiGet<SpendingComparison>('/spending/compare', { month }),
    apiGet<SpendingSummary>('/spending/summary', { month }),
    apiGet<Transaction[]>('/spending/transactions', { from, to, text, category, limit: TRANSACTIONS_LIMIT }),
    // through가 없으면 API는 마지막 거래의 달을 쓴다: 보고 있는 달로 맞춘다.
    apiGet<Recurring>('/spending/recurring', { through: month }),
  ]);

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-2xl font-semibold">지출</h1>
          <MonthPicker month={month} currentMonth={currentMonth} />
        </div>
        <AnalyzeButton month={month} currentMonth={currentMonth} />
      </div>

      <Section title="총지출">
        {comparison.ok ? (
          // 건수를 받지 못했으면 합계를 그대로 보인다.
          <SpendingTotal comparison={comparison.data} empty={summary.ok && summary.data.count === 0} />
        ) : (
          <LoadError />
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="카테고리별">
          {!summary.ok ? (
            <LoadError />
          ) : summary.data.count === 0 ? (
            <Empty />
          ) : (
            <div className="space-y-4">
              <CategoryChart
                data={summary.data.byCategory.map(({ category, total }) => ({ category, total }))}
              />
              <CategoryTable summary={summary.data} />
            </div>
          )}
        </Section>
        <Section title="많이 쓴 가맹점">
          {!summary.ok ? (
            <LoadError />
          ) : summary.data.count === 0 ? (
            <Empty />
          ) : (
            <MerchantTable merchants={summary.data.topMerchants} />
          )}
        </Section>
      </div>

      <Section title="거래 내역">
        <div className="space-y-4">
          <TransactionsFilter params={params} />
          {transactions.ok ? <TransactionsTable transactions={transactions.data} /> : <LoadError />}
        </div>
      </Section>

      <Section title="정기 결제">{recurring.ok ? <RecurringList recurring={recurring.data} /> : <LoadError />}</Section>
    </div>
  );
}
