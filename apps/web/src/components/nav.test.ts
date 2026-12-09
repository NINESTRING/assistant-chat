import { expect, test } from 'vitest';
import { isActivePath } from './nav';

test('홈은 /에서만 활성이다', () => {
  expect(isActivePath('/', '/')).toBe(true);
  expect(isActivePath('/spending', '/')).toBe(false);
});

test('다른 메뉴는 접두어 경로 조각으로 활성이다', () => {
  expect(isActivePath('/spending', '/spending')).toBe(true);
  expect(isActivePath('/spending/2026-11', '/spending')).toBe(true);
  expect(isActivePath('/spendingx', '/spending')).toBe(false);
  expect(isActivePath('/diary', '/spending')).toBe(false);
});
