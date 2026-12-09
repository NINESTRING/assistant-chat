import { LoadError } from '@/components/load-error';
import { PeriodFilter } from '@/components/period-filter';
import { SCHEDULES_LIMIT, ScheduleList, scheduleHeading } from '@/components/schedules/schedule-list';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api';
import type { ScheduleList as Schedules } from '@/lib/api-types';
import { scheduleApiRange, scheduleParams, type SearchParams } from '@/lib/search-params';

export default async function SchedulesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = scheduleParams(await searchParams);
  const result = await apiGet<Schedules>('/schedules', { ...scheduleApiRange(params), limit: SCHEDULES_LIMIT });

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">일정</h1>
        <PeriodFilter action="/schedules" from={params.from} to={params.to} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{scheduleHeading(params)}</CardTitle>
        </CardHeader>
        <CardContent>{result.ok ? <ScheduleList schedules={result.data.schedules} /> : <LoadError />}</CardContent>
      </Card>
    </div>
  );
}
