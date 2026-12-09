import { Empty } from '@/components/empty';
import type { RunningSummary as Running, Workout } from '@/lib/api-types';
import { formatDistance } from '@/lib/format';

function Stat({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2 space-y-0.5' : 'space-y-0.5'}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}

/** 한 번의 달리기를 `날짜 · 거리 · (시간 또는 페이스)`로. 없는 값은 `-`. */
function runLine(run: Workout | null, last: string | null): string {
  if (run === null) return '-';
  return `${run.date} · ${run.distanceM === null ? '-' : formatDistance(run.distanceM)} · ${last ?? '-'}`;
}

/** 기간의 달리기 요약. 숫자는 전부 API 값이다(거리만 `formatDistance`로 km 표시). 달리기가 없으면(`null`) 빈 상태. */
export function RunningSummary({ running }: { running: Running | null }) {
  if (running === null) return <Empty />;
  const { longest, fastest } = running;
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <Stat label="거리" value={formatDistance(running.totalDistanceM)} />
      <Stat label="횟수" value={`${running.count}회`} />
      <Stat label="시간" value={running.totalDuration} />
      <Stat label="평균 페이스" value={running.averagePace ?? '-'} />
      <Stat wide label="가장 긴 달리기" value={runLine(longest, longest?.duration ?? null)} />
      <Stat wide label="가장 빠른 달리기" value={runLine(fastest, fastest?.pace ?? null)} />
    </dl>
  );
}
