// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { AnalyzeButton } from './analyze-button';

const startWith = vi.fn();
vi.mock('@/components/chat/chat-context', () => ({ useChatPanel: () => ({ startWith }) }));

afterEach(() => {
  cleanup();
  startWith.mockClear();
  vi.unstubAllGlobals();
});

test('분석 버튼은 받은 문장으로 대화를 시작한다', async () => {
  const fetchMock = vi.fn(async () => Response.json({ text: '2026-11 지출을 분석해 줘.' }));
  vi.stubGlobal('fetch', fetchMock);
  render(<AnalyzeButton month="2026-11" currentMonth="2026-11" />);
  await userEvent.click(screen.getByRole('button', { name: '이번 달 지출 분석' }));
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/prompts/analyze-month?month=2026-11', { cache: 'no-store' });
  expect(startWith).toHaveBeenCalledExactlyOnceWith('2026-11 지출을 분석해 줘.');
});

test('분석 버튼은 실패하면 짧은 오류만 보인다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'x' }, { status: 502 })));
  render(<AnalyzeButton month="2026-11" currentMonth="2026-11" />);
  await userEvent.click(screen.getByRole('button', { name: '이번 달 지출 분석' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(startWith).not.toHaveBeenCalled();
});

test('분석 버튼은 연결이 끊겨도 오류만 보인다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
  render(<AnalyzeButton month="2026-11" currentMonth="2026-11" />);
  await userEvent.click(screen.getByRole('button', { name: '이번 달 지출 분석' }));
  expect((await screen.findByRole('alert')).textContent).toContain('분석을 시작하지 못했습니다');
  expect(startWith).not.toHaveBeenCalled();
});

test('보고 있는 달이 이번 달(한국 시간)이 아니면 그 달 이름으로', async () => {
  const fetchMock = vi.fn(async () => Response.json({ text: '2026-01 지출을 분석해 줘.' }));
  vi.stubGlobal('fetch', fetchMock);
  render(<AnalyzeButton month="2026-01" currentMonth="2026-12" />);
  expect(screen.queryByRole('button', { name: '이번 달 지출 분석' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: '1월 지출 분석' }));
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/prompts/analyze-month?month=2026-01', { cache: 'no-store' });
});

test('11월, 12월처럼 두 자리 달도 그대로', () => {
  render(<AnalyzeButton month="2025-11" currentMonth="2026-12" />);
  expect(screen.getByRole('button', { name: '11월 지출 분석' })).toBeTruthy();
});
