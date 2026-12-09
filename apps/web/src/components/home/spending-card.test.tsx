// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { ApiResult } from '@/lib/api';
import type { SpendingComparison, SpendingSummary } from '@/lib/api-types';
import { SpendingCard } from './spending-card';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

const comparison = (total: number, difference: number): ApiResult<SpendingComparison> => ({
  ok: true,
  data: { month: '2026-12', baseMonth: '2026-11', total, baseTotal: total - difference, difference, categories: [] },
});
const summary = (count: number): ApiResult<SpendingSummary> => ({
  ok: true,
  data: { month: '2026-12', total: 0, count, byCategory: [], topMerchants: [] },
});

test('이 달 거래가 없으면 0원이 아니라 기록이 없습니다(비교 줄도 없다)', () => {
  render(<SpendingCard result={comparison(0, -21000)} summary={summary(0)} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
  expect(screen.queryByText('0원')).toBeNull();
  expect(screen.queryByText(/지난달 대비/)).toBeNull();
});

test('거래가 있어 합계가 0원이면 0원과 비교 줄', () => {
  render(<SpendingCard result={comparison(0, -21000)} summary={summary(2)} />);
  expect(screen.getByText('0원')).toBeTruthy();
  expect(screen.getByText('지난달 대비 -21,000원 (-100%)')).toBeTruthy();
  expect(screen.queryByText('기록이 없습니다')).toBeNull();
});

test('건수를 못 받았으면 합계를 그대로 보인다', () => {
  render(<SpendingCard result={comparison(75300, 54300)} summary={{ ok: false, kind: 'unreachable' }} />);
  expect(screen.getByText('75,300원')).toBeTruthy();
  expect(screen.getByText('지난달 대비 +54,300원 (+259%)')).toBeTruthy();
});
