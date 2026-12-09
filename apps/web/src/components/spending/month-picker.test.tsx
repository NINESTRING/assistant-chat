// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { MonthPicker } from './month-picker';

afterEach(cleanup);

test('이번 달에서는 다음 달 링크가 없다', () => {
  render(<MonthPicker month="2026-12" currentMonth="2026-12" />);
  expect(screen.getByRole('link', { name: '이전 달' }).getAttribute('href')).toBe('/spending?month=2026-11');
  expect(screen.queryByRole('link', { name: '다음 달' })).toBeNull();
  expect(screen.getByText('2026년 12월')).toBeTruthy();
});

test('지난달에서는 다음 달로 해를 넘긴다', () => {
  render(<MonthPicker month="2025-12" currentMonth="2026-02" />);
  expect(screen.getByRole('link', { name: '다음 달' }).getAttribute('href')).toBe('/spending?month=2026-01');
});
