// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { renderWithRouter } from '@/components/test-router';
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
  // 메서드 속성이 없어도 폼의 기본은 GET이다(next/form은 method를 받지 않는다).
  expect((form as HTMLFormElement).method).toBe('get');
  expect((form.querySelector('input[name="month"]') as HTMLInputElement).value).toBe('2026-11');
  expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('2026-11-01');
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('2026-11-30');
  expect((screen.getByLabelText('카테고리') as HTMLSelectElement).value).toBe('카페·간식');
  expect((screen.getByLabelText('가맹점') as HTMLInputElement).value).toBe('스타벅스');
  expect(screen.getByLabelText('가맹점').getAttribute('maxlength')).toBe('100');
});

test('거래 필터 제출은 숨은 month와 함께 클라이언트 이동으로 쿼리를 바꾼다', async () => {
  const { push } = renderWithRouter(
    <TransactionsFilter params={{ month: '2026-11', from: '2026-11-01', to: '2026-11-30', category: '카페·간식' }} />,
  );
  await userEvent.type(screen.getByLabelText('가맹점'), '스타벅스');
  await userEvent.click(screen.getByRole('button', { name: '검색' }));
  expect(push).toHaveBeenCalledOnce();
  const target = new URL(push.mock.calls[0][0] as string);
  expect(target.pathname).toBe('/spending');
  expect(Object.fromEntries(target.searchParams)).toEqual({
    month: '2026-11',
    from: '2026-11-01',
    to: '2026-11-30',
    category: '카페·간식',
    text: '스타벅스',
  });
});
