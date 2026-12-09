import type { PersonalRecord } from '@/lib/api-types';

/** 거리별 최고 기록 네 칸(5K, 10K, 하프, 풀). 기록이 없으면(`record: null`) `기록 없음`. */
export function PersonalRecords({ records }: { records: PersonalRecord[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {records.map(({ distance, record }) => (
        <li key={distance} className="space-y-1 rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{distance}</p>
          {record ? (
            <>
              <p className="text-lg font-semibold tabular-nums">{record.duration ?? '-'}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {record.date} · {record.pace ?? '-'}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">기록 없음</p>
          )}
        </li>
      ))}
    </ul>
  );
}
