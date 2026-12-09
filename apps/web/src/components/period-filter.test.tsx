// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { PeriodFilter } from './period-filter';
import { renderWithRouter } from './test-router';

afterEach(cleanup);

test('기간 필터는 받은 경로로 가는 GET 폼이다', () => {
  render(<PeriodFilter action="/workouts" from="2026-01-01" to="2026-12-09" />);
  const form = screen.getByRole('search');
  // 메서드 속성이 없어도 폼의 기본은 GET이다(next/form은 method를 받지 않는다).
  expect((form as HTMLFormElement).method).toBe('get');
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

test('제출은 문서를 다시 불러오지 않고 클라이언트 이동으로 쿼리를 바꾼다', async () => {
  const { push } = renderWithRouter(<PeriodFilter action="/workouts" from="2026-01-01" to="2026-12-09" />);
  await userEvent.click(screen.getByRole('button', { name: '보기' }));
  expect(push).toHaveBeenCalledOnce();
  const target = new URL(push.mock.calls[0][0] as string);
  expect(target.pathname).toBe('/workouts');
  expect(Object.fromEntries(target.searchParams)).toEqual({ from: '2026-01-01', to: '2026-12-09' });
});
