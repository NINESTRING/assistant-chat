// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { WorkoutSummary } from '@/lib/api-types';
import { RunningCard } from './running-card';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

const noRunning: WorkoutSummary = {
  from: '2026-12-01',
  to: '2026-12-31',
  byKind: [{ kind: 'yoga', count: 1, lastDoneOn: '2026-12-02', totalDuration: '1:00:00' }],
  running: null,
  byMonth: [{ month: '2026-12', kind: 'yoga', count: 1 }],
};

test('달리기 기록이 없는 홈 카드', () => {
  render(<RunningCard result={{ ok: true, data: noRunning }} />);
  expect(screen.getByText('이번 달 달리기 기록이 없습니다')).toBeTruthy();
  expect(screen.getByRole('link', { name: '달리기' }).getAttribute('href')).toBe('/workouts');
});

test('달리기 카드는 API의 거리·시간·페이스를 보인다', () => {
  render(
    <RunningCard
      result={{
        ok: true,
        data: {
          ...noRunning,
          running: { count: 3, totalDistanceM: 15200, totalDuration: '1:20:00', averagePace: '5:16/km', longest: null, fastest: null },
        },
      }}
    />,
  );
  expect(screen.getByText('15.2km')).toBeTruthy();
  expect(screen.getByText(/3회/)).toBeTruthy();
  expect(screen.getByText(/5:16\/km/)).toBeTruthy();
});

test('달리기 카드는 실패하면 카드 안에 오류를 보인다', () => {
  render(<RunningCard result={{ ok: false, kind: 'unreachable' }} />);
  expect(screen.getByText('데이터를 불러오지 못했습니다.')).toBeTruthy();
  expect(screen.getByRole('link', { name: '달리기' })).toBeTruthy();
});
