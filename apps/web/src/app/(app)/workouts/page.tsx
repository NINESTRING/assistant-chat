import type { ReactNode } from 'react';
import { Empty } from '@/components/empty';
import { LoadError } from '@/components/load-error';
import { PeriodFilter } from '@/components/period-filter';
import { KindSummaryTable } from '@/components/workouts/kind-summary-table';
import { MonthlyChart } from '@/components/workouts/monthly-chart';
import { MonthlyTable } from '@/components/workouts/monthly-table';
import { PersonalRecords } from '@/components/workouts/personal-records';
import { RunningSummary } from '@/components/workouts/running-summary';
import { WORKOUTS_LIMIT, WorkoutList } from '@/components/workouts/workout-list';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api';
import type { PersonalRecord, Workout, WorkoutSummary } from '@/lib/api-types';
import { workoutParams, type SearchParams } from '@/lib/search-params';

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
export default async function WorkoutsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const now = new Date(); // 요청 때의 한국 시간 올해·오늘
  const { from, to } = workoutParams(await searchParams, now);
  const [summary, records, workouts] = await Promise.all([
    apiGet<WorkoutSummary>('/workouts/summary', { from, to }),
    apiGet<PersonalRecord[]>('/workouts/records'), // 기간과 상관없는 전체 기간의 최고 기록
    apiGet<Workout[]>('/workouts', { from, to, limit: WORKOUTS_LIMIT }),
  ]);

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">운동</h1>
        <PeriodFilter action="/workouts" from={from} to={to} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="종목별">{summary.ok ? <KindSummaryTable byKind={summary.data.byKind} /> : <LoadError />}</Section>
        <Section title="달리기">{summary.ok ? <RunningSummary running={summary.data.running} /> : <LoadError />}</Section>
      </div>

      <Section title="월별 횟수">
        {!summary.ok ? (
          <LoadError />
        ) : summary.data.byMonth.length === 0 ? (
          <Empty />
        ) : (
          <div className="space-y-4">
            <MonthlyChart byMonth={summary.data.byMonth} />
            <MonthlyTable byMonth={summary.data.byMonth} />
          </div>
        )}
      </Section>

      <Section title="최고 기록">{records.ok ? <PersonalRecords records={records.data} /> : <LoadError />}</Section>

      <Section title="운동 목록">{workouts.ok ? <WorkoutList workouts={workouts.data} /> : <LoadError />}</Section>
    </div>
  );
}
