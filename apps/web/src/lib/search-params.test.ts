import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CATEGORIES } from './categories';
import { diaryParams, scheduleApiRange, scheduleParams, spendingParams, workoutParams } from './search-params';

// 2026-11-30T15:00Z는 한국 시간으로 2026-12-01 00:00: 자정·월말 경계.
const now = new Date('2026-11-30T15:00:00Z');

test('month가 없으면 한국 시간의 이번 달', () => {
  expect(spendingParams({}, now)).toEqual({ month: '2026-12', from: '2026-12-01', to: '2026-12-31' });
});

test('잘못된 month는 이번 달로', () => {
  expect(spendingParams({ month: '2026-13' }, now).month).toBe('2026-12');
  expect(spendingParams({ month: 'abc' }, now).month).toBe('2026-12');
  expect(spendingParams({ month: '' }, now).month).toBe('2026-12');
});

test('month가 여러 개면 첫 값을 쓴다', () => {
  expect(spendingParams({ month: ['2026-02', '2026-03'] }, now).month).toBe('2026-02');
});

test('기간이 없으면 그 달 전체', () => {
  expect(spendingParams({ month: '2026-02' }, now)).toEqual({ month: '2026-02', from: '2026-02-01', to: '2026-02-28' });
  expect(spendingParams({ month: '2028-02' }, now)).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
});

test('기간은 한쪽만 줘도 다른 쪽은 그 달의 끝', () => {
  expect(spendingParams({ month: '2026-11', from: '2026-11-10' }, now)).toMatchObject({ from: '2026-11-10', to: '2026-11-30' });
  expect(spendingParams({ month: '2026-11', to: '2026-11-10' }, now)).toMatchObject({ from: '2026-11-01', to: '2026-11-10' });
});

test('잘못된 날짜와 뒤집힌 기간은 그 달 전체로', () => {
  expect(spendingParams({ month: '2026-11', from: '2026-02-30' }, now)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
  expect(spendingParams({ month: '2026-11', to: '11/10' }, now)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
  expect(spendingParams({ month: '2026-11', from: '2026-11-20', to: '2026-11-10' }, now)).toMatchObject({
    from: '2026-11-01',
    to: '2026-11-30',
  });
});

test('검색어는 앞뒤 공백을 빼고, 비었거나 100자를 넘으면 뺀다', () => {
  expect(spendingParams({ text: '  스타벅스 ' }, now).text).toBe('스타벅스');
  expect(spendingParams({ text: '   ' }, now)).not.toHaveProperty('text');
  expect(spendingParams({ text: '가'.repeat(100) }, now).text).toBe('가'.repeat(100));
  expect(spendingParams({ text: '가'.repeat(101) }, now)).not.toHaveProperty('text');
});

test('모르는 카테고리는 뺀다', () => {
  expect(spendingParams({ category: '카페·간식' }, now).category).toBe('카페·간식');
  expect(spendingParams({ category: '카페' }, now)).not.toHaveProperty('category');
});

test('카테고리 목록이 API와 같다', () => {
  // 이 테스트 파일에서 apps/api의 목록까지의 상대 경로. 파일이 없으면 readFileSync가 던져 실패한다(건너뛰지 않는다).
  const source = readFileSync(new URL('../../../api/src/spending/categories.ts', import.meta.url), 'utf8');
  const list = source.match(/CATEGORIES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  expect(list, 'apps/api의 CATEGORIES 선언을 찾지 못했습니다').not.toBeNull();
  const apiCategories = [...list![1].matchAll(/'([^']*)'/g)].map((match) => match[1]);
  expect(apiCategories.length).toBeGreaterThan(0);
  expect([...CATEGORIES]).toEqual(apiCategories);
});

describe('diaryParams', () => {
  test('아무것도 없으면 빈 값', () => {
    expect(diaryParams({})).toEqual({});
  });

  test('키워드 "미용실, ,염색"은 미용실,염색으로', () => {
    expect(diaryParams({ keywords: '미용실, ,염색' })).toEqual({ keywords: '미용실,염색' });
  });

  test('키워드가 비면 파라미터를 보내지 않는다', () => {
    expect(diaryParams({ keywords: '' })).not.toHaveProperty('keywords');
    expect(diaryParams({ keywords: ' , ,' })).not.toHaveProperty('keywords');
  });

  test('API 상한(한 단어 40자, 20개)을 넘는 키워드는 버린다', () => {
    expect(diaryParams({ keywords: '가'.repeat(40) }).keywords).toBe('가'.repeat(40));
    expect(diaryParams({ keywords: '가'.repeat(41) })).not.toHaveProperty('keywords');
    const twenty = Array.from({ length: 20 }, (_, i) => `w${i}`).join(',');
    expect(diaryParams({ keywords: twenty }).keywords).toBe(twenty);
    expect(diaryParams({ keywords: `${twenty},w20` })).not.toHaveProperty('keywords');
  });

  test('2026-02-30 같은 형식만 맞는 날짜는 API에 맡기지 않고 버린다', () => {
    expect(diaryParams({ from: '2026-02-30', to: '2026-03-01' })).toEqual({ to: '2026-03-01' });
    expect(diaryParams({ from: '2026-3-1' })).toEqual({});
    expect(diaryParams({ to: '2026-13-01' })).toEqual({});
  });

  test('from이 to보다 뒤면 둘 다 버린다', () => {
    expect(diaryParams({ from: '2026-11-20', to: '2026-11-10', keywords: '미용실' })).toEqual({ keywords: '미용실' });
  });

  test('기간은 한쪽만 줘도 된다', () => {
    expect(diaryParams({ from: '2026-11-01' })).toEqual({ from: '2026-11-01' });
    expect(diaryParams({ from: '2026-11-01', to: '2026-11-01' })).toEqual({ from: '2026-11-01', to: '2026-11-01' });
  });
});

describe('workoutParams', () => {
  test('운동 기본 기간은 한국 시간의 올해', () => {
    expect(workoutParams({}, new Date('2026-12-31T15:00:00Z'))).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(workoutParams({}, new Date('2026-12-31T14:59:00Z'))).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  test('한쪽만 주면 다른 쪽은 기본값', () => {
    const now = new Date('2026-12-09T03:00:00Z');
    expect(workoutParams({ from: '2025-06-01' }, now)).toEqual({ from: '2025-06-01', to: '2026-12-09' });
    expect(workoutParams({ to: '2026-06-30' }, now)).toEqual({ from: '2026-01-01', to: '2026-06-30' });
  });

  test('2026-02-30 같은 형식만 맞는 날짜는 API에 맡기지 않고 버린다', () => {
    const now = new Date('2026-12-09T03:00:00Z');
    expect(workoutParams({ from: '2026-02-30', to: '2026-02-31' }, now)).toEqual({ from: '2026-01-01', to: '2026-12-09' });
  });

  test('from이 to보다 뒤면 둘 다 버린다', () => {
    const now = new Date('2026-12-09T03:00:00Z');
    expect(workoutParams({ from: '2026-11-20', to: '2026-11-10' }, now)).toEqual({ from: '2026-01-01', to: '2026-12-09' });
    // 미래의 from만 주면 기본 to(오늘)보다 뒤라 둘 다 기본값
    expect(workoutParams({ from: '2027-03-01' }, now)).toEqual({ from: '2026-01-01', to: '2026-12-09' });
  });
});

describe('scheduleParams', () => {
  test('기간이 없으면 빈 값(다가오는 일정)', () => {
    expect(scheduleParams({})).toEqual({});
    expect(scheduleApiRange({})).toEqual({});
  });

  test('2026-02-30 같은 형식만 맞는 날짜는 API에 맡기지 않고 버린다', () => {
    expect(scheduleParams({ from: '2026-02-30', to: '2026-03-31' })).toEqual({ to: '2026-03-31' });
    expect(scheduleParams({ from: '2026-11-01T09:00' })).toEqual({});
  });

  test('from이 to보다 뒤면 둘 다 버린다', () => {
    expect(scheduleParams({ from: '2026-11-20', to: '2026-11-10' })).toEqual({});
  });

  test('API에는 그날 00:00부터 23:59까지의 한국 로컬 시각으로 보낸다', () => {
    expect(scheduleApiRange({ from: '2026-11-01', to: '2026-11-30' })).toEqual({
      from: '2026-11-01T00:00',
      to: '2026-11-30T23:59',
    });
    expect(scheduleApiRange({ to: '2026-11-30' })).toEqual({ to: '2026-11-30T23:59' });
  });
});
