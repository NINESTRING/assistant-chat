// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { renderWithRouter } from '@/components/test-router';
import type { DiaryEntry } from '@/lib/api-types';
import { DIARY_LIMIT, DiaryFilter, DiaryList } from './diary-list';

afterEach(cleanup);

const entry: DiaryEntry = {
  id: 7,
  date: '2026-12-05',
  content: '미용실에 갔다.\n<b>염색</b>도 했다.',
  tags: ['미용실', '염색'],
};

test('일기는 날짜, 줄바꿈을 지킨 글, 태그 배지를 보인다', () => {
  render(<DiaryList entries={[entry]} />);
  const item = screen.getByRole('article');
  expect(within(item).getByText('2026-12-05')).toBeTruthy();
  const content = within(item).getByText(/미용실에 갔다/);
  expect(content.textContent).toBe('미용실에 갔다.\n<b>염색</b>도 했다.'); // HTML로 해석하지 않는다
  expect(content.querySelector('b')).toBeNull();
  expect(content.className).toContain('whitespace-pre-wrap');
  expect(within(item).getByText('미용실', { selector: '[data-slot="badge"]' })).toBeTruthy();
  expect(within(item).getByText('염색', { selector: '[data-slot="badge"]' })).toBeTruthy();
});

test('긴 일기는 자르지 않고 전부 보인다', () => {
  const long = '가'.repeat(5000);
  render(<DiaryList entries={[{ ...entry, content: long, tags: [] }]} />);
  expect(screen.getByText(long).textContent).toHaveLength(5000);
  expect(screen.getByText(long).className).not.toContain('line-clamp');
});

test('일기가 없으면 기록이 없습니다', () => {
  render(<DiaryList entries={[]} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
  expect(screen.queryByRole('article')).toBeNull();
});

test('상한만큼 오면 기간을 좁히라고 알린다', () => {
  const entries = Array.from({ length: DIARY_LIMIT }, (_, index) => ({ ...entry, id: index + 1 }));
  render(<DiaryList entries={entries} />);
  expect(screen.getByText(`최근 ${DIARY_LIMIT}건까지 보입니다. 기간이나 키워드로 좁혀 보세요.`)).toBeTruthy();
});

test('일기 필터는 GET 폼으로 지금 값을 채운다', () => {
  render(<DiaryFilter params={{ keywords: '미용실,염색', from: '2026-11-01', to: '2026-11-30' }} />);
  const form = screen.getByRole('search');
  // 메서드 속성이 없어도 폼의 기본은 GET이다(next/form은 method를 받지 않는다).
  expect((form as HTMLFormElement).method).toBe('get');
  expect(form.getAttribute('action')).toBe('/diary');
  expect((screen.getByLabelText('키워드') as HTMLInputElement).value).toBe('미용실,염색');
  expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('2026-11-01');
  expect((screen.getByLabelText('종료일') as HTMLInputElement).value).toBe('2026-11-30');
  expect(screen.getByRole('link', { name: '초기화' }).getAttribute('href')).toBe('/diary');
});

test('일기 필터는 값이 없으면 빈칸', () => {
  render(<DiaryFilter params={{}} />);
  expect((screen.getByLabelText('키워드') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('시작일') as HTMLInputElement).value).toBe('');
});

test('일기 필터 제출은 클라이언트 이동으로 쿼리를 바꾼다', async () => {
  const { push } = renderWithRouter(<DiaryFilter params={{ keywords: '미용실' }} />);
  await userEvent.click(screen.getByRole('button', { name: '검색' }));
  expect(push).toHaveBeenCalledOnce();
  const target = new URL(push.mock.calls[0][0] as string);
  expect(target.pathname).toBe('/diary');
  expect(target.searchParams.get('keywords')).toBe('미용실');
});
