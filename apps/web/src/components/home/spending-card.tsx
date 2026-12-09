import { Empty } from '@/components/empty';
import type { ApiResult } from '@/lib/api';
import type { SpendingComparison, SpendingSummary } from '@/lib/api-types';
import { formatDelta, formatWon } from '@/lib/format';
import { CardLoadError, LinkCard } from './link-card';

/**
 * 이번 달 합계와 지난달 대비. 이 달 거래가 하나도 없으면(`summary`의 count가 0) `0원` 대신 `기록이 없습니다`.
 * 건수를 받지 못했으면 합계를 그대로 보인다.
 */
export function SpendingCard({
  result,
  summary,
}: {
  result: ApiResult<SpendingComparison>;
  summary: ApiResult<SpendingSummary>;
}) {
  const empty = summary.ok && summary.data.count === 0;
  return (
    <LinkCard href="/spending" title="이번 달 지출">
      {!result.ok ? (
        <CardLoadError />
      ) : empty ? (
        <Empty />
      ) : (
        <div className="space-y-1">
          <p className="text-2xl font-semibold tabular-nums">{formatWon(result.data.total)}</p>
          <p className="text-muted-foreground tabular-nums">
            지난달 대비 {formatDelta(result.data.difference, result.data.baseTotal)}
          </p>
        </div>
      )}
    </LinkCard>
  );
}
