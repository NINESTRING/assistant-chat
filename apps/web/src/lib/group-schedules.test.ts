import { expect, test } from 'vitest';
import type { Schedule } from './api-types';
import { groupByDate } from './group-schedules';

function schedule(id: number, startsAt: string): Schedule {
  return {
    id,
    title: `일정 ${id}`,
    startsAt,
    place: null,
    memo: null,
    reminders: { dayBefore: 'pending', hourBefore: 'pending' },
  };
}

test('groupByDate는 같은 날 둘과 다른 날 하나를 입력 순서대로 묶는다', () => {
  const a = schedule(1, '2026-12-13T09:00');
  const b = schedule(2, '2026-12-13T23:59');
  const c = schedule(3, '2026-12-14T00:00');
  expect(groupByDate([a, b, c])).toEqual([
    { date: '2026-12-13', items: [a, b] },
    { date: '2026-12-14', items: [c] },
  ]);
});

test('groupByDate는 날짜 순서를 바꾸지 않는다', () => {
  const late = schedule(1, '2026-12-14T10:00');
  const early = schedule(2, '2026-12-13T10:00');
  expect(groupByDate([late, early]).map((group) => group.date)).toEqual(['2026-12-14', '2026-12-13']);
});

test('groupByDate는 빈 배열이면 빈 배열', () => {
  expect(groupByDate([])).toEqual([]);
});
