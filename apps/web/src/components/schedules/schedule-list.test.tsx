// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { Schedule } from '@/lib/api-types';
import { SCHEDULES_LIMIT, ScheduleList, scheduleHeading } from './schedule-list';

afterEach(cleanup);

const dentist: Schedule = {
  id: 1,
  title: '치과 진료',
  startsAt: '2026-12-13T09:30',
  place: '강남역',
  memo: '보험증 챙기기',
  reminders: { dayBefore: 'sent', hourBefore: 'pending' },
};
const dinner: Schedule = { ...dentist, id: 2, title: '저녁 약속', startsAt: '2026-12-13T23:59', place: null, memo: null };
const newYear: Schedule = { ...dentist, id: 3, title: '새해 등산', startsAt: '2027-01-01T00:00', place: null, memo: null };

test('일정은 날짜별로 묶어 한국어 날짜 제목 아래 시각, 제목, 장소, 메모를 보인다', () => {
  render(<ScheduleList schedules={[dentist, dinner, newYear]} />);
  const headings = screen.getAllByRole('heading').map((heading) => heading.textContent);
  expect(headings).toEqual(['2026년 12월 13일 (일)', '2027년 1월 1일 (금)']);

  const first = screen.getByRole('region', { name: '2026년 12월 13일 (일)' });
  const items = within(first).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(within(items[0]).getByText('09:30')).toBeTruthy();
  expect(within(items[0]).getByText('치과 진료')).toBeTruthy();
  expect(within(items[0]).getByText('강남역')).toBeTruthy();
  expect(within(items[0]).getByText('보험증 챙기기')).toBeTruthy();
  expect(within(items[1]).getByText('23:59')).toBeTruthy();

  const second = screen.getByRole('region', { name: '2027년 1월 1일 (금)' });
  expect(within(second).getByText('00:00')).toBeTruthy();
});

test('알림 상태는 보이지 않는다', () => {
  const { container } = render(<ScheduleList schedules={[dentist]} />);
  expect(container.textContent).not.toMatch(/sent|pending|skipped|알림/);
});

test('일정이 없으면 기록이 없습니다', () => {
  render(<ScheduleList schedules={[]} />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
  expect(screen.queryByRole('heading')).toBeNull();
});

test('상한만큼 오면 기간을 좁히라고 알린다', () => {
  const many = Array.from({ length: SCHEDULES_LIMIT }, (_, index) => ({ ...dinner, id: index + 1 }));
  render(<ScheduleList schedules={many} />);
  expect(screen.getByText(`앞의 ${SCHEDULES_LIMIT}건까지 보입니다. 기간을 좁혀 보세요.`)).toBeTruthy();
});

test('기간이 없으면 다가오는 일정, 고르면 그 기간', () => {
  expect(scheduleHeading({})).toBe('다가오는 일정');
  expect(scheduleHeading({ from: '2026-11-01', to: '2026-11-30' })).toBe('2026-11-01 ~ 2026-11-30 일정');
  expect(scheduleHeading({ from: '2026-11-01' })).toBe('2026-11-01부터의 일정');
  expect(scheduleHeading({ to: '2026-12-31' })).toBe('지금부터 2026-12-31까지의 일정');
});
