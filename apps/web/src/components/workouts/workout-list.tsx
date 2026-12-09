import { Empty } from '@/components/empty';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Workout } from '@/lib/api-types';
import { formatDistance } from '@/lib/format';
import { kindLabel } from '@/lib/workouts';

/** 운동 목록에 받는 건수(브리프의 `/workouts?limit=100`, API 상한 200 안). */
export const WORKOUTS_LIMIT = 100;

/** 운동 목록(API 순서, 최신순). 시간·페이스는 API가 만든 문자열 그대로, 없으면 `-`. */
export function WorkoutList({ workouts }: { workouts: Workout[] }) {
  if (workouts.length === 0) return <Empty />;
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>날짜</TableHead>
            <TableHead>종목</TableHead>
            <TableHead className="text-right">거리</TableHead>
            <TableHead className="text-right">시간</TableHead>
            <TableHead className="text-right">페이스</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {workouts.map((workout) => (
            <TableRow key={workout.id}>
              <TableCell className="tabular-nums">{workout.date}</TableCell>
              <TableCell>
                {kindLabel(workout.kind)}
                {workout.memo && <span className="text-muted-foreground"> · {workout.memo}</span>}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {workout.distanceM === null ? '-' : formatDistance(workout.distanceM)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{workout.duration ?? '-'}</TableCell>
              <TableCell className="text-right tabular-nums">{workout.pace ?? '-'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {workouts.length >= WORKOUTS_LIMIT && (
        <p className="pt-2 text-xs text-muted-foreground">최근 {WORKOUTS_LIMIT}건까지 보입니다. 기간을 좁혀 보세요.</p>
      )}
    </>
  );
}
