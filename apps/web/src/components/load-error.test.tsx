// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { LoadError } from './load-error';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => {
  cleanup();
  refresh.mockClear();
});

test('LoadError는 불러오지 못했다는 문구를 보인다', () => {
  render(<LoadError />);
  expect(screen.getByText('데이터를 불러오지 못했습니다.')).toBeTruthy();
});

test('LoadError의 다시 시도가 refresh를 부른다', async () => {
  render(<LoadError />);
  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(refresh).toHaveBeenCalledTimes(1);
});
