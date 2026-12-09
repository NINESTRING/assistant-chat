import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TOOL_LABELS, toolDoneLabel, toolFailedLabel, toolLabel, toolStoppedLabel } from './tool-labels';

// apps/web/src/components/chat → apps/api/src
const API_SRC = join(import.meta.dirname, '../../../../api/src');

function apiToolNames(): string[] {
  // 없으면 readdirSync가 던진다: 경로가 바뀌면 조용히 0개로 통과하지 않는다.
  const files = readdirSync(API_SRC, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) =>
      readdirSync(join(API_SRC, dir.name))
        .filter((name) => name.endsWith('.tools.ts'))
        .map((name) => join(API_SRC, dir.name, name)),
    );
  if (files.length === 0) throw new Error(`${API_SRC}에서 *.tools.ts를 찾지 못했습니다.`);
  return files.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\bname: '([^']+)'/g)].map((match) => match[1]));
}

test('API의 Tool 22개에 전부 문구가 있다', () => {
  const names = apiToolNames();
  expect(names.length).toBeGreaterThanOrEqual(22);
  expect(new Set(names).size).toBe(names.length);
  expect(new Set(Object.keys(TOOL_LABELS))).toEqual(new Set(names));
  expect(Object.keys(TOOL_LABELS)).toHaveLength(22);
  expect(TOOL_LABELS['summarize-spending']).toBe('지출 요약 조회 중');
  expect(TOOL_LABELS['add-schedule']).toBe('일정 추가 중');
});

test('모르는 Tool은 작업 중', () => {
  expect(toolLabel('no-such-tool')).toBe('작업 중');
  expect(toolLabel('add-schedule')).toBe('일정 추가 중');
});

test('끝난 Tool은 완료, 실패한 Tool은 실패, 멈춘 Tool은 중단으로 바꿔 보인다', () => {
  expect(toolDoneLabel('add-schedule')).toBe('일정 추가 완료');
  expect(toolFailedLabel('add-schedule')).toBe('일정 추가 실패');
  expect(toolStoppedLabel('add-schedule')).toBe('일정 추가 중단');
  expect(toolDoneLabel('no-such-tool')).toBe('작업 완료');
});

test('모든 문구는 " 중"으로 끝난다(완료·실패로 바꿀 수 있게)', () => {
  for (const label of Object.values(TOOL_LABELS)) expect(label).toMatch(/ 중$/);
});
