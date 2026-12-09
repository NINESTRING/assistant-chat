import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { WorkoutSummary } from '@/lib/api-types';
import { kindLabel, monthlyCounts } from '@/lib/workouts';

/** 월별 횟수 차트의 글 대안: 같은 숫자(API의 `byMonth`)를 달 × 종목 표로 보인다. */
export function MonthlyTable({ byMonth }: { byMonth: WorkoutSummary['byMonth'] }) {
  const { kinds, rows } = monthlyCounts(byMonth);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>달</TableHead>
          {kinds.map((kind) => (
            <TableHead key={kind} className="text-right">
              {kindLabel(kind)}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ month, counts }) => (
          <TableRow key={month}>
            <TableCell className="tabular-nums">{month}</TableCell>
            {kinds.map((kind) => (
              <TableCell key={kind} className="text-right tabular-nums">
                {counts[kind]}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
