// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { PersonalRecord, RunningSummary as Running, Workout } from '@/lib/api-types';
import { KindSummaryTable } from './kind-summary-table';
import { MonthlyTable } from './monthly-table';
import { PersonalRecords } from './personal-records';
import { RunningSummary } from './running-summary';
import { WORKOUTS_LIMIT, WorkoutList } from './workout-list';

afterEach(cleanup);

const run: Workout = {
  id: 1,
  date: '2026-11-03',
  kind: 'running',
  distanceM: 5000,
  durationS: 1500,
  memo: '한강',
  duration: '25:00',
  pace: '5:00/km',
};
const yoga: Workout = { id: 2, date: '2026-11-04', kind: 'yoga', distanceM: null, durationS: null, memo: null, duration: null, pace: null };

test('종목별 표는 한국어 종목, 횟수, 마지막 날, API의 총 시간을 보이고 null이면 -', () => {
  render(
    <KindSummaryTable
      byKind={[
        { kind: 'running', count: 12, lastDoneOn: '2026-11-03', totalDuration: '5:10:00' },
        { kind: 'yoga', count: 3, lastDoneOn: '2026-11-04', totalDuration: null },
        { kind: 'swimming', count: 1, lastDoneOn: '2026-10-01', totalDuration: '30:00' },
      ]}
    />,
  );
  const running = screen.getByRole('row', { name: /달리기/ });
  expect(within(running).getByText('12회')).toBeTruthy();
  expect(within(running).getByText('5:10:00')).toBeTruthy();
  expect(within(running).getByText('2026-11-03')).toBeTruthy();
  const yogaRow = screen.getByRole('row', { name: /요가/ });
  expect(within(yogaRow).getByText('-')).toBeTruthy();
  expect(screen.getByRole('row', { name: /swimming/ })).toBeTruthy();
});

test('종목별 기록이 없으면 기록이 없습니다', () => {
  render(<KindSummaryTable byKind={[]} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
});

const running: Running = {
  count: 3,
  totalDistanceM: 15200,
  totalDuration: '1:20:00',
  averagePace: '5:16/km',
  longest: { ...run, id: 9, date: '2026-11-20', distanceM: 10000, duration: '52:00', pace: '5:12/km' },
  fastest: run,
};

test('달리기 요약은 API의 거리·횟수·시간·페이스와 가장 긴·빠른 달리기를 보인다', () => {
  render(<RunningSummary running={running} />);
  expect(screen.getByText('15.2km')).toBeTruthy();
  expect(screen.getByText('3회')).toBeTruthy();
  expect(screen.getByText('1:20:00')).toBeTruthy();
  expect(screen.getByText('5:16/km')).toBeTruthy();
  expect(screen.getByText('2026-11-20 · 10.0km · 52:00')).toBeTruthy();
  expect(screen.getByText('2026-11-03 · 5.0km · 5:00/km')).toBeTruthy();
});

test('평균 페이스가 null이면 -', () => {
  render(<RunningSummary running={{ ...running, averagePace: null, longest: null, fastest: null }} />);
  expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(3);
});

test('달리기가 없으면 기록이 없습니다', () => {
  render(<RunningSummary running={null} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
});

test('최고 기록은 네 칸이고 기록이 없으면 기록 없음', () => {
  const records: PersonalRecord[] = [
    { distance: '5K', meters: 5000, record: run },
    { distance: '10K', meters: 10000, record: null },
    { distance: '하프', meters: 21097, record: null },
    { distance: '풀', meters: 42195, record: null },
  ];
  render(<PersonalRecords records={records} />);
  const cells = screen.getAllByRole('listitem');
  expect(cells).toHaveLength(4);
  expect(within(cells[0]).getByText('5K')).toBeTruthy();
  expect(within(cells[0]).getByText('25:00')).toBeTruthy();
  expect(within(cells[0]).getByText('2026-11-03 · 5:00/km')).toBeTruthy();
  expect(within(cells[1]).getByText('10K')).toBeTruthy();
  expect(within(cells[1]).getByText('기록 없음')).toBeTruthy();
  expect(within(cells[3]).getByText('풀')).toBeTruthy();
});

test('월별 표는 차트와 같은 숫자를 글로 보인다', () => {
  render(
    <MonthlyTable
      byMonth={[
        { month: '2026-10', kind: 'running', count: 3 },
        { month: '2026-11', kind: 'running', count: 1 },
        { month: '2026-11', kind: 'yoga', count: 2 },
      ]}
    />,
  );
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['달', '달리기', '요가']);
  const october = screen.getByRole('row', { name: /2026-10/ });
  expect(within(october).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['2026-10', '3', '0']);
  const november = screen.getByRole('row', { name: /2026-11/ });
  expect(within(november).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['2026-11', '1', '2']);
});

test('운동 목록은 API의 거리·시간·페이스를 보이고 없는 값은 비운다', () => {
  render(<WorkoutList workouts={[yoga, run]} />);
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows).toHaveLength(2);
  expect(within(rows[0]).getByText('요가')).toBeTruthy();
  expect(within(rows[0]).getAllByText('-')).toHaveLength(3);
  expect(within(rows[1]).getByText('달리기')).toBeTruthy();
  expect(within(rows[1]).getByText('5.0km')).toBeTruthy();
  expect(within(rows[1]).getByText('25:00')).toBeTruthy();
  expect(within(rows[1]).getByText('5:00/km')).toBeTruthy();
  expect(within(rows[1]).getByText(/한강/)).toBeTruthy();
});

test('운동이 없으면 기록이 없습니다', () => {
  render(<WorkoutList workouts={[]} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
});

test('운동이 상한만큼 오면 기간을 좁히라고 알린다', () => {
  render(<WorkoutList workouts={Array.from({ length: WORKOUTS_LIMIT }, (_, index) => ({ ...run, id: index + 1 }))} />);
  expect(screen.getByText(`최근 ${WORKOUTS_LIMIT}건까지 보입니다. 기간을 좁혀 보세요.`)).toBeTruthy();
});
