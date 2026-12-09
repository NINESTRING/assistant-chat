import { expect, test } from 'vitest';
import type { ConversationDetail, StoredMessage } from '@/lib/api-types';
import { INTERRUPTED_NOTE, hasNoResult, toUIMessages } from './history';

function detail(messages: StoredMessage[]): ConversationDetail {
  return {
    id: 'c1',
    ownerId: 'o1',
    title: '대화',
    answeringUntil: null,
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
    messages,
  };
}

const at = '2026-12-09T00:00:00.000Z';

// apps/api/test/chat.e2e-spec.ts가 저장하는 모양: 질문, tool-call, tool-result, 답변.
const toolTurn: StoredMessage[] = [
  { role: 'user', content: '미용실 언제 갔지?', createdAt: at },
  {
    role: 'assistant',
    content: [{ type: 'tool-call', toolCallId: 'call-1', toolName: 'search-diary', input: { keywords: ['미용실'] } }],
    createdAt: at,
  },
  {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolCallId: 'call-1',
        toolName: 'search-diary',
        output: { type: 'json', value: { entries: [{ content: '미용실에서 머리 잘랐다' }] } },
      },
    ],
    createdAt: at,
  },
  { role: 'assistant', content: [{ type: 'text', text: '일기 1건을\n찾았어요.' }], createdAt: at },
];

test('질문·Tool 호출·결과·답변 4개가 메시지 2개가 된다', () => {
  const messages = toUIMessages(detail(toolTurn));
  expect(messages).toEqual([
    { id: 'h-0', role: 'user', parts: [{ type: 'text', text: '미용실 언제 갔지?' }] },
    {
      id: 'h-1',
      role: 'assistant',
      parts: [
        {
          type: 'tool-search-diary',
          toolCallId: 'call-1',
          state: 'output-available',
          input: { keywords: ['미용실'] },
          output: { entries: [{ content: '미용실에서 머리 잘랐다' }] },
        },
        { type: 'text', text: '일기 1건을\n찾았어요.' },
      ],
    },
  ]);
});

test('끊긴 턴은 끊긴 답변 표시', () => {
  // apps/api/test/chat-interrupted.e2e-spec.ts가 저장하는 모양
  const messages = toUIMessages(
    detail([
      { role: 'user', content: '내일 치과 일정 넣어 줘', createdAt: at },
      {
        role: 'assistant',
        content: [{ type: 'tool-call', toolCallId: 'call-add', toolName: 'add-schedule', input: { title: '치과' } }],
        createdAt: at,
      },
      {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolCallId: 'call-add',
            toolName: 'add-schedule',
            output: { type: 'json', value: { title: '치과' } },
          },
        ],
        createdAt: at,
      },
      { role: 'assistant', content: INTERRUPTED_NOTE, createdAt: at },
    ]),
  );
  expect(messages).toHaveLength(2);
  expect(messages[1].parts).toEqual([
    expect.objectContaining({ type: 'tool-add-schedule', state: 'output-available' }),
    { type: 'data-interrupted', data: null },
  ]);
  // 안내 문구는 말풍선 텍스트로 나오지 않는다.
  expect(JSON.stringify(messages)).not.toContain(INTERRUPTED_NOTE);
});

test('빈 대화는 빈 배열', () => {
  expect(toUIMessages(detail([]))).toEqual([]);
});

test('실패한 Tool 결과는 오류 상태, 결과 없는 호출은 끝난 오류 상태가 된다', () => {
  const messages = toUIMessages(
    detail([
      { role: 'user', content: '거래 999999 지워 줘', createdAt: at },
      {
        role: 'assistant',
        content: [
          { type: 'tool-call', toolCallId: 'a', toolName: 'delete-transaction', input: { id: 999999 } },
          { type: 'tool-call', toolCallId: 'b', toolName: 'list-schedules', input: {} },
        ],
        createdAt: at,
      },
      {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolCallId: 'a',
            toolName: 'delete-transaction',
            output: { type: 'error-text', value: 'There is no transaction 999999' },
          },
        ],
        createdAt: at,
      },
    ]),
  );
  expect(messages[1].parts).toEqual([
    expect.objectContaining({ type: 'tool-delete-transaction', state: 'output-error', errorText: 'There is no transaction 999999' }),
    expect.objectContaining({ type: 'tool-list-schedules', state: 'output-error' }),
  ]);  // 결과 없는 호출만 표시가 붙는다. 진짜 Tool 오류는 문구가 무엇이든 표시가 없다.
  expect(messages[1].parts.map(hasNoResult)).toEqual([false, true]);
});

test('Tool 오류 문구가 우연히 no result여도 결과 없는 호출로 보지 않는다', () => {
  const messages = toUIMessages(
    detail([
      { role: 'user', content: '일정', createdAt: at },
      { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'a', toolName: 'list-schedules', input: {} }], createdAt: at },
      {
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId: 'a', toolName: 'list-schedules', output: { type: 'error-text', value: 'no result' } }],
        createdAt: at,
      },
    ]),
  );
  expect(messages[1].parts[0]).toMatchObject({ state: 'output-error', errorText: 'no result' });
  expect(hasNoResult(messages[1].parts[0])).toBe(false);
});

test('모르는 part와 system 메시지는 건너뛰고, 연속 턴의 id는 고유하다', () => {
  const messages = toUIMessages(
    detail([
      { role: 'system', content: '지시문', createdAt: at },
      { role: 'user', content: [{ type: 'text', text: '안녕' }, { type: 'image', image: 'x' }], createdAt: at },
      { role: 'assistant', content: [{ type: 'reasoning', text: '생각' }, { type: 'text', text: '반가워요' }], createdAt: at },
      { role: 'user', content: '또', createdAt: at },
      { role: 'assistant', content: '네', createdAt: at },
    ]),
  );
  expect(messages.map((message) => [message.id, message.role])).toEqual([
    ['h-1', 'user'],
    ['h-2', 'assistant'],
    ['h-3', 'user'],
    ['h-4', 'assistant'],
  ]);
  expect(messages[0].parts).toEqual([{ type: 'text', text: '안녕' }]);
  expect(messages[1].parts).toEqual([{ type: 'text', text: '반가워요' }]);
  expect(messages[3].parts).toEqual([{ type: 'text', text: '네' }]);
});
