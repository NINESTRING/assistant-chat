import type { SpendingComparison } from '@/lib/api-types';
import { formatDelta, formatWon } from '@/lib/format';

/** 이 달의 총지출과 전월 대비. 증감은 API의 difference, baseTotal로만 만든다. */
export function SpendingTotal({ comparison }: { comparison: SpendingComparison }) {
  return (
    <div className="space-y-1">
      <p className="text-3xl font-semibold tabular-nums">{formatWon(comparison.total)}</p>
      <p className="text-muted-foreground tabular-nums">
        {comparison.baseMonth} 대비 {formatDelta(comparison.difference, comparison.baseTotal)}
      </p>
    </div>
  );
}
