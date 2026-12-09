import { Empty } from '@/components/empty';
import type { ApiResult } from '@/lib/api';
import type { ScheduleList } from '@/lib/api-types';
import { formatScheduleTime } from '@/lib/kst';
import { CardLoadError, LinkCard } from './link-card';

export function SchedulesCard({ result }: { result: ApiResult<ScheduleList> }) {
  return (
    <LinkCard href="/schedules" title="다가오는 일정">
      {!result.ok ? (
        <CardLoadError />
      ) : result.data.schedules.length === 0 ? (
        <Empty />
      ) : (
        <ul className="space-y-2">
          {result.data.schedules.map((schedule) => (
            <li key={schedule.id} className="flex flex-col">
              <span className="text-muted-foreground tabular-nums">{formatScheduleTime(schedule.startsAt)}</span>
              <span>
                {schedule.title}
                {schedule.place && <span className="text-muted-foreground"> · {schedule.place}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </LinkCard>
  );
}
