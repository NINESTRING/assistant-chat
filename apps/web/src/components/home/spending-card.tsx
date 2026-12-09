import type { ApiResult } from '@/lib/api';
import type { SpendingComparison } from '@/lib/api-types';
import { formatDelta, formatWon } from '@/lib/format';
import { CardLoadError, LinkCard } from './link-card';

export function SpendingCard({ result }: { result: ApiResult<SpendingComparison> }) {
  return (
    <LinkCard href="/spending" title="이번 달 지출">
      {!result.ok ? (
        <CardLoadError />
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
