// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { PeriodFilter } from './period-filter';

afterEach(cleanup);

test('기간 필터는 받은 경로로 가는 GET 폼이다', () => {
  render(<PeriodFilter action="/workouts" from="2026-01-01" to="2026-12-09" />);
  const form = screen.getByRole('search');
  expect(form.getAttribute('method')?.toLowerCase()).toBe('get');
  expect(form.getAttribute('action')).toBe('/workouts');
  expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('2026-01-01');
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('2026-12-09');
  expect(screen.getByRole('link', { name: '초기화' }).getAttribute('href')).toBe('/workouts');
});

test('기간이 없으면 빈칸', () => {
  render(<PeriodFilter action="/schedules" />);
  expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('');
});
