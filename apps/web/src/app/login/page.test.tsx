// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import LoginPage from './page';

afterEach(cleanup);

const page = async (error?: string) => render(await LoginPage({ searchParams: Promise.resolve(error === undefined ? {} : { error }) }));

test('오류가 없으면 로그인 버튼만', async () => {
  await page();
  expect(screen.getByRole('button', { name: '로그인' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('error=1은 다시 시도하라는 문구', async () => {
  await page('1');
  expect(screen.getByRole('alert').textContent).toBe('로그인하지 못했습니다. 다시 시도해 주세요.');
});

test('error=cookie는 쿠키 크기 초과 문구', async () => {
  await page('cookie');
  expect(screen.getByRole('alert').textContent).toBe('로그인 정보를 저장할 수 없습니다(쿠키 크기 초과). 관리자에게 알려 주세요.');
});
