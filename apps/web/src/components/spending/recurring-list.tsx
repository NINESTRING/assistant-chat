import { Empty } from '@/components/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Recurring } from '@/lib/api-types';
import { formatWon } from '@/lib/format';

/** 정기 결제 후보. 기간(`from`~`through`)과 금액은 API 값 그대로 보인다. */
export function RecurringList({ recurring }: { recurring: Recurring }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground tabular-nums">
        {recurring.from} ~ {recurring.through}
      </p>
      {recurring.recurring.length === 0 ? (
        <Empty />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>가맹점</TableHead>
              <TableHead>카테고리</TableHead>
              <TableHead className="text-right">결제한 달</TableHead>
              <TableHead className="text-right">마지막 결제</TableHead>
              <TableHead className="text-right">금액</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recurring.recurring.map((charge, index) => (
              <TableRow key={`${charge.merchant}-${charge.amount}-${index}`}>
                <TableCell>{charge.merchant}</TableCell>
                <TableCell>{charge.category}</TableCell>
                <TableCell className="text-right tabular-nums">{charge.months.length}개월</TableCell>
                <TableCell className="text-right tabular-nums">{charge.lastChargedOn}</TableCell>
                <TableCell className="text-right tabular-nums">{formatWon(charge.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
