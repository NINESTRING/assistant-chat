import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { MerchantTotal } from '@/lib/api-types';
import { formatWon } from '@/lib/format';

export function MerchantTable({ merchants }: { merchants: MerchantTotal[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>가맹점</TableHead>
          <TableHead className="text-right">건수</TableHead>
          <TableHead className="text-right">금액</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {merchants.map((merchant) => (
          <TableRow key={merchant.merchant}>
            <TableCell>{merchant.merchant}</TableCell>
            <TableCell className="text-right tabular-nums">{merchant.count}</TableCell>
            <TableCell className="text-right tabular-nums">{formatWon(merchant.total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
