import { describe, expect, it } from 'vitest';
import { formatDayHeading, formatScheduleTime, isMonth, kstMonth, kstToday, monthRange, nextMonth, previousMonth } from './kst';

describe('kst', () => {
  it('kstMonth는 한국 시간 월 경계를 따른다', () => {
    expect(kstMonth(new Date('2026-11-30T14:59:59Z'))).toBe('2026-11');
    expect(kstMonth(new Date('2026-11-30T15:00:00Z'))).toBe('2026-12');
  });
  it('kstToday는 연말 경계를 넘긴다', () => {
    expect(kstToday(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
    expect(kstToday(new Date('2026-12-09T00:00:00Z'))).toBe('2026-12-09');
  });
  it('previousMonth는 연초를 넘긴다', () => {
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-12')).toBe('2026-11');
  });
  it('nextMonth는 연말을 넘긴다', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2026-09')).toBe('2026-10');
  });
  it('monthRange는 윤년과 월말을 맞춘다', () => {
    expect(monthRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(monthRange('2026-02').to).toBe('2026-02-28');
    expect(monthRange('2026-12').to).toBe('2026-12-31');
    expect(monthRange('2026-04').to).toBe('2026-04-30');
  });
  it('formatScheduleTime은 받은 한국 시각을 그대로 보이고 요일은 날짜에서 구한다', () => {
    expect(formatScheduleTime('2030-06-10T14:00')).toBe('6월 10일 (월) 14:00');
    expect(formatScheduleTime('2030-06-10T00:05')).toBe('6월 10일 (월) 00:05');
    expect(formatScheduleTime('2026-12-13T23:59')).toBe('12월 13일 (일) 23:59');
  });
  it('formatDayHeading은 날짜 문자열을 옮기지 않고 요일을 달력에서 구한다', () => {
    expect(formatDayHeading('2026-12-13')).toBe('2026년 12월 13일 (일)');
    expect(formatDayHeading('2026-12-31')).toBe('2026년 12월 31일 (목)');
    expect(formatDayHeading('2027-01-01')).toBe('2027년 1월 1일 (금)');
    expect(formatDayHeading('2028-02-29')).toBe('2028년 2월 29일 (화)');
  });
  it('isMonth는 형식을 검사한다', () => {
    expect(isMonth('2026-12')).toBe(true);
    expect(isMonth('2026-13')).toBe(false);
    expect(isMonth('2026-00')).toBe(false);
    expect(isMonth('2026-1')).toBe(false);
    expect(isMonth(undefined)).toBe(false);
  });
});
