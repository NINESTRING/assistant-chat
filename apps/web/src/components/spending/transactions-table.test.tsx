// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { Transaction } from '@/lib/api-types';
import { TransactionsFilter, TransactionsTable } from './transactions-table';

afterEach(cleanup);

const purchase: Transaction = {
  id: 4,
  date: '2026-11-03',
  merchant: '스타벅스 강남점',
  amount: 4500,
  category: '카페·간식',
  card: '신한 1234',
  memo: null,
};
const refund: Transaction = { ...purchase, id: 5, date: '2026-11-04', amount: -4500, memo: '취소' };

test('거래 표는 환불을 음수로 보인다', () => {
  render(<TransactionsTable transactions={[refund, purchase]} />);
  const rows = screen.getAllByRole('row').slice(1); // 첫 줄은 머리글
  expect(rows).toHaveLength(2);
  expect(within(rows[0]).getByText('-4,500원')).toBeTruthy();
  expect(within(rows[1]).getByText('4,500원')).toBeTruthy();
  expect(within(rows[0]).getByText('2026-11-04')).toBeTruthy();
});

test('거래가 없으면 기록이 없습니다', () => {
  render(<TransactionsTable transactions={[]} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});

test('거래 필터는 GET 폼으로 지금 값을 채운다', () => {
  render(
    <TransactionsFilter
      params={{ month: '2026-11', from: '2026-11-01', to: '2026-11-30', text: '스타벅스', category: '카페·간식' }}
    />,
  );
  const form = screen.getByRole('search');
  expect(form.getAttribute('method')?.toLowerCase()).toBe('get');
  expect((form.querySelector('input[name="month"]') as HTMLInputElement).value).toBe('2026-11');
  expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('2026-11-01');
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('2026-11-30');
  expect((screen.getByLabelText('카테고리') as HTMLSelectElement).value).toBe('카페·간식');
  expect((screen.getByLabelText('가맹점') as HTMLInputElement).value).toBe('스타벅스');
  expect(screen.getByLabelText('가맹점').getAttribute('maxlength')).toBe('100');
});
