import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CATEGORIES } from './categories';
import { spendingParams } from './search-params';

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
