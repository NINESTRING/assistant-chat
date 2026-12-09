/** apps/api의 `WORKOUT_KINDS` 순서 그대로. 목록이 같은지는 테스트가 확인한다. */
export const KIND_LABELS: Record<string, string> = { running: '달리기', yoga: '요가' };

/** 종목의 한국어 이름. 모르는 종목은 받은 값 그대로 보인다. */
export function kindLabel(kind: string): string {
  return Object.hasOwn(KIND_LABELS, kind) ? KIND_LABELS[kind] : kind;
}

export interface MonthlyCounts {
  /** 처음 나온 순서의 종목 */
  kinds: string[];
  /** API가 준 달 순서. 그 달에 기록이 없는 종목은 0 */
  rows: { month: string; counts: Record<string, number> }[];
}

/**
 * `/workouts/summary`의 `byMonth`(달·종목마다 한 줄)를 달마다 한 줄로 펼친다. 숫자는 API의 `count`를 옮기기만 하고
 * 더하지 않는다.
 */
export function monthlyCounts(byMonth: { month: string; kind: string; count: number }[]): MonthlyCounts {
  const kinds: string[] = [];
  const rows: MonthlyCounts['rows'] = [];
  const byKey = new Map<string, Record<string, number>>();
  for (const { month, kind, count } of byMonth) {
    if (!kinds.includes(kind)) kinds.push(kind);
    let counts = byKey.get(month);
    if (!counts) {
      counts = {};
      byKey.set(month, counts);
      rows.push({ month, counts });
    }
    counts[kind] = count;
  }
  for (const row of rows) for (const kind of kinds) row.counts[kind] ??= 0;
  return { kinds, rows };
}
