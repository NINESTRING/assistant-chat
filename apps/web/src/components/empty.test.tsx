// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Empty } from './empty';

afterEach(cleanup);

test('Empty는 기록이 없습니다를 보인다', () => {
  render(<Empty />);
  expect(screen.getByText('기록이 없습니다')).toBeTruthy();
});

test('Empty는 message로 문구를 바꾼다', () => {
  render(<Empty message="대화 기록이 없습니다" />);
  expect(screen.getByText('대화 기록이 없습니다')).toBeTruthy();
  expect(screen.queryByText('기록이 없습니다')).toBeNull();
});
