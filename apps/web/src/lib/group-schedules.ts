import type { Schedule } from './api-types';

/**
 * 일정을 날짜별로 묶는다. 날짜는 한국 로컬 시각 `startsAt`의 앞 10글자이고 `Date`로 바꾸지 않는다. 입력 순서(API의
 * 시작 시각 순)를 그대로 지킨다: 같은 날짜가 떨어져 와도 처음 나온 묶음에 넣는다.
 */
export function groupByDate(schedules: Schedule[]): { date: string; items: Schedule[] }[] {
  const groups: { date: string; items: Schedule[] }[] = [];
  const byDate = new Map<string, Schedule[]>();
  for (const schedule of schedules) {
    const date = schedule.startsAt.slice(0, 10);
    let items = byDate.get(date);
    if (!items) {
      items = [];
      byDate.set(date, items);
      groups.push({ date, items });
    }
    items.push(schedule);
  }
  return groups;
}
