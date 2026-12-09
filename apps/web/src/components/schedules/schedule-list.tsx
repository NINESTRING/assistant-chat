import { Empty } from '@/components/empty';
import type { Schedule } from '@/lib/api-types';
import { groupByDate } from '@/lib/group-schedules';
import { formatDayHeading } from '@/lib/kst';
import type { ScheduleParams } from '@/lib/search-params';

/** API가 한 번에 주는 최대 건수(`/schedules`의 limit 상한). */
export const SCHEDULES_LIMIT = 200;

/**
 * 보고 있는 범위의 제목. 기간이 없으면 API는 지금 이후만 주므로 `다가오는 일정`. `from`을 고르면 그날 00:00부터라
 * 지난 일정도 들어간다. `to`만 고르면 시작은 여전히 지금이다.
 */
export function scheduleHeading({ from, to }: ScheduleParams): string {
  if (from !== undefined && to !== undefined) return `${from} ~ ${to} 일정`;
  if (from !== undefined) return `${from}부터의 일정`;
  if (to !== undefined) return `지금부터 ${to}까지의 일정`;
  return '다가오는 일정';
}

/**
 * 날짜별로 묶은 일정. 날짜와 시각은 API의 한국 로컬 시각 문자열에서 바로 읽는다(`Date`로 옮기지 않는다).
 * 알림 상태(`reminders`)는 보이지 않는다.
 */
export function ScheduleList({ schedules }: { schedules: Schedule[] }) {
  if (schedules.length === 0) return <Empty />;
  return (
    <div className="space-y-6">
      {groupByDate(schedules).map(({ date, items }) => {
        const heading = formatDayHeading(date);
        return (
          <section key={date} aria-label={heading} className="space-y-2">
            <h2 className="text-sm font-semibold">{heading}</h2>
            <ul className="space-y-2">
              {items.map((schedule) => (
                <li key={schedule.id} className="flex gap-4">
                  <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{schedule.startsAt.slice(11, 16)}</span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium">{schedule.title}</p>
                    {schedule.place && <p className="text-sm text-muted-foreground">{schedule.place}</p>}
                    {schedule.memo && <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{schedule.memo}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {schedules.length >= SCHEDULES_LIMIT && (
        <p className="text-xs text-muted-foreground">앞의 {SCHEDULES_LIMIT}건까지 보입니다. 기간을 좁혀 보세요.</p>
      )}
    </div>
  );
}
