import { Empty } from '@/components/empty';
import type { ApiResult } from '@/lib/api';
import type { WorkoutSummary } from '@/lib/api-types';
import { formatDistance } from '@/lib/format';
import { CardLoadError, LinkCard } from './link-card';

export function RunningCard({ result }: { result: ApiResult<WorkoutSummary> }) {
  return (
    <LinkCard href="/workouts" title="달리기">
      {!result.ok ? (
        <CardLoadError />
      ) : result.data.running === null ? (
        <Empty message="이번 달 달리기 기록이 없습니다" />
      ) : (
        <div className="space-y-1">
          <p className="text-2xl font-semibold tabular-nums">{formatDistance(result.data.running.totalDistanceM)}</p>
          <p className="text-muted-foreground tabular-nums">
            이번 달 {result.data.running.count}회 · {result.data.running.totalDuration}
            {result.data.running.averagePace && ` · 평균 ${result.data.running.averagePace}`}
          </p>
        </div>
      )}
    </LinkCard>
  );
}
