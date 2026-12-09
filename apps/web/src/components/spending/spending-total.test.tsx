// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { SpendingComparison } from '@/lib/api-types';
import { SpendingTotal } from './spending-total';

afterEach(cleanup);

const comparison: SpendingComparison = {
  month: '2020-01',
  baseMonth: '2019-12',
  total: 0,
  baseTotal: 0,
  difference: 0,
  categories: [],
};

test('거래가 없는 달은 0원이 아니라 기록이 없습니다(비교 줄도 없다)', () => {
  render(<SpendingTotal comparison={comparison} empty />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
  expect(screen.queryByText('0원')).toBeNull();
  expect(screen.queryByText(/대비/)).toBeNull();
});

test('거래가 있어 합계가 0원인 달은 0원', () => {
  render(<SpendingTotal comparison={{ ...comparison, baseTotal: 5000, difference: -5000 }} empty={false} />);
  expect(screen.getByText('0원')).toBeTruthy();
  expect(screen.getByText('2019-12 대비 -5,000원 (-100%)')).toBeTruthy();
});
