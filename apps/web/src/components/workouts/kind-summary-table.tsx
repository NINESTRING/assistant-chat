import { Empty } from '@/components/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { WorkoutKindSummary } from '@/lib/api-types';
import { kindLabel } from '@/lib/workouts';

/** 종목별 횟수와 총 시간. 시간은 API의 `totalDuration` 그대로, 시간 기록이 없으면(`null`) `-`. */
export function KindSummaryTable({ byKind }: { byKind: WorkoutKindSummary[] }) {
  if (byKind.length === 0) return <Empty />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>종목</TableHead>
          <TableHead className="text-right">횟수</TableHead>
          <TableHead className="text-right">총 시간</TableHead>
          <TableHead className="text-right">마지막</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {byKind.map((kind) => (
          <TableRow key={kind.kind}>
            <TableCell>{kindLabel(kind.kind)}</TableCell>
            <TableCell className="text-right tabular-nums">{kind.count}회</TableCell>
            <TableCell className="text-right tabular-nums">{kind.totalDuration ?? '-'}</TableCell>
            <TableCell className="text-right tabular-nums">{kind.lastDoneOn}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
