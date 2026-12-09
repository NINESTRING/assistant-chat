import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { KIND_LABELS, kindLabel, monthlyCounts } from './workouts';

test('종목 이름은 한국어로, 모르는 종목은 받은 값 그대로', () => {
  expect(kindLabel('running')).toBe('달리기');
  expect(kindLabel('yoga')).toBe('요가');
  expect(kindLabel('swimming')).toBe('swimming');
});

test('종목 목록이 API와 같다', () => {
  // 이 테스트 파일에서 apps/api의 목록까지의 상대 경로. 파일이 없으면 readFileSync가 던져 실패한다(건너뛰지 않는다).
  const source = readFileSync(new URL('../../../api/src/workouts/workouts.service.ts', import.meta.url), 'utf8');
  const list = source.match(/WORKOUT_KINDS\s*=\s*\[([\s\S]*?)\]\s*as const/);
  expect(list, 'apps/api의 WORKOUT_KINDS 선언을 찾지 못했습니다').not.toBeNull();
  const apiKinds = [...list![1].matchAll(/'([^']*)'/g)].map((match) => match[1]);
  expect(apiKinds.length).toBeGreaterThan(0);
  expect(Object.keys(KIND_LABELS)).toEqual(apiKinds);
});

test('monthlyCounts는 달마다 한 줄로 펼치고, 그 달에 없는 종목은 0', () => {
  expect(
    monthlyCounts([
      { month: '2026-10', kind: 'running', count: 3 },
      { month: '2026-11', kind: 'running', count: 1 },
      { month: '2026-11', kind: 'yoga', count: 2 },
    ]),
  ).toEqual({
    kinds: ['running', 'yoga'],
    rows: [
      { month: '2026-10', counts: { running: 3, yoga: 0 } },
      { month: '2026-11', counts: { running: 1, yoga: 2 } },
    ],
  });
});

test('monthlyCounts는 빈 배열이면 빈 값', () => {
  expect(monthlyCounts([])).toEqual({ kinds: [], rows: [] });
});
