import { Empty } from '@/components/empty';
import type { SpendingComparison } from '@/lib/api-types';
import { formatDelta, formatWon } from '@/lib/format';

/**
 * 이 달의 총지출과 전월 대비. 증감은 API의 difference, baseTotal로만 만든다. `empty`(이 달 거래가 없음)면 `0원` 대신
 * `기록이 없습니다`이고 비교 줄도 없다. 거래가 있어 합계가 0원인 달은 `0원`이다.
 */
export function SpendingTotal({ comparison, empty }: { comparison: SpendingComparison; empty: boolean }) {
  if (empty) return <Empty />;
  return (
    <div className="space-y-1">
      <p className="text-3xl font-semibold tabular-nums">{formatWon(comparison.total)}</p>
      <p className="text-muted-foreground tabular-nums">
        {comparison.baseMonth} 대비 {formatDelta(comparison.difference, comparison.baseTotal)}
      </p>
    </div>
  );
}
