// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { SpendingSummary } from '@/lib/api-types';
import { CategoryTable } from './category-table';

afterEach(cleanup);

const summary: SpendingSummary = {
  month: '2026-11',
  total: 21500,
  count: 2,
  byCategory: [
    { category: '구독', total: 17000, count: 1 },
    { category: '카페·간식', total: 4500, count: 1 },
  ],
  topMerchants: [],
};

test('카테고리 표는 API의 합계와 비중을 보인다', () => {
  render(<CategoryTable summary={summary} />);
  const row = screen.getByRole('row', { name: /구독/ });
  expect(within(row).getByText('17,000원')).toBeTruthy();
  expect(within(row).getByText('79%')).toBeTruthy();
  expect(screen.getByRole('columnheader', { name: '비중' })).toBeTruthy();
});

test('달 합계가 0 이하면 비중을 뺀다', () => {
  render(
    <CategoryTable
      summary={{ ...summary, total: -4500, count: 1, byCategory: [{ category: '카페·간식', total: -4500, count: 1 }] }}
    />,
  );
  expect(screen.getByText('-4,500원')).toBeTruthy();
  expect(screen.queryByRole('columnheader', { name: '비중' })).toBeNull();
});
