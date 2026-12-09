import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { INTERRUPTED_NOTE } from './history';

// apps/web/src/components/chat → apps/api/src/chat/turn-log.ts. 없으면 readFileSync가 던진다.
const TURN_LOG = join(import.meta.dirname, '../../../../api/src/chat/turn-log.ts');

test('웹의 INTERRUPTED_NOTE는 API의 상수와 같은 문구다', () => {
  const source = readFileSync(TURN_LOG, 'utf8');
  const match = source.match(/export const INTERRUPTED_NOTE = '([^']+)';/);
  if (!match) throw new Error(`${TURN_LOG}에서 INTERRUPTED_NOTE를 찾지 못했습니다.`);
  expect(INTERRUPTED_NOTE).toBe(match[1]);
});
