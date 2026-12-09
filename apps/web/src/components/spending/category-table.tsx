import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { SpendingSummary } from '@/lib/api-types';
import { formatWon } from '@/lib/format';

/**
 * 카테고리별 합계 표. 차트와 같은 숫자를 글로도 보인다. 비중은 API의 `category.total / summary.total`이고, 달 합계가
 * 0 이하면(환불이 더 큰 달) 뜻이 없어 뺀다.
 */
export function CategoryTable({ summary }: { summary: SpendingSummary }) {
  const showShare = summary.total > 0;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>카테고리</TableHead>
          <TableHead className="text-right">건수</TableHead>
          <TableHead className="text-right">금액</TableHead>
          {showShare && <TableHead className="text-right">비중</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {summary.byCategory.map((category) => (
          <TableRow key={category.category}>
            <TableCell>{category.category}</TableCell>
            <TableCell className="text-right tabular-nums">{category.count}</TableCell>
            <TableCell className="text-right tabular-nums">{formatWon(category.total)}</TableCell>
            {showShare && (
              <TableCell className="text-right tabular-nums">
                {Math.round((category.total / summary.total) * 100)}%
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
