import { INTERRUPTED_NOTE, TurnLog, attachTurnLog, turnLogOf } from './turn-log.js';

describe('TurnLog', () => {
  it('비어 있으면 메시지가 없다', () => {
    expect(new TurnLog().toMessages()).toEqual([]);
  });

  it('호출 두 건을 assistant, tool, 안내 순서의 메시지 세 개로 만든다', () => {
    const log = new TurnLog();
    log.record({ toolCallId: 'c1', toolName: 'add-schedule', input: { title: '치과' }, output: { id: 7 } });
    log.record({ toolCallId: 'c2', toolName: 'write-diary', input: { content: 'x' }, error: 'Bad Request' });
    expect(log.size).toBe(2);
    const messages = log.toMessages();
    expect(messages).toHaveLength(3);
    const [calls, results, note] = messages;
    expect(calls).toMatchObject({
      role: 'assistant',
      content: [
        { type: 'tool-call', toolCallId: 'c1', toolName: 'add-schedule', input: { title: '치과' } },
        { type: 'tool-call', toolCallId: 'c2', toolName: 'write-diary' },
      ],
    });
    expect(results).toMatchObject({
      role: 'tool',
      content: [
        { type: 'tool-result', toolCallId: 'c1', toolName: 'add-schedule', output: { type: 'json', value: { id: 7 } } },
        { type: 'tool-result', toolCallId: 'c2', toolName: 'write-diary', output: { type: 'error-text', value: 'Bad Request' } },
      ],
    });
    expect(note).toEqual({ role: 'assistant', content: INTERRUPTED_NOTE });
  });

  it('문자열 결과는 text로, 결과가 없으면 null로 남긴다', () => {
    const log = new TurnLog();
    log.record({ toolCallId: 'c1', toolName: 'a', input: {}, output: '완료' });
    log.record({ toolCallId: 'c2', toolName: 'b', input: {} });
    const [, results] = log.toMessages();
    expect(results).toMatchObject({
      content: [{ output: { type: 'text', value: '완료' } }, { output: { type: 'json', value: null } }],
    });
  });

  it('안내 문구는 브리프와 같다', () => {
    expect(INTERRUPTED_NOTE).toBe('(이 답변은 중간에 끊겼습니다. 위 작업은 이미 실행되었으니 다시 실행하지 마세요.)');
  });
});

describe('attachTurnLog / turnLogOf', () => {
  it('요청 객체마다 자기 로그를 준다', () => {
    const a = {};
    const b = {};
    const logA = attachTurnLog(a);
    expect(turnLogOf(a)).toBe(logA);
    expect(turnLogOf(b)).toBeUndefined();
    const logB = attachTurnLog(b);
    logA.record({ toolCallId: 'c1', toolName: 'x', input: {} });
    expect(turnLogOf(b)).toBe(logB);
    expect(logB.size).toBe(0);
  });

  it('요청 객체에 보이는 속성을 남기지 않는다', () => {
    const request = {};
    attachTurnLog(request);
    expect(Object.keys(request)).toEqual([]);
  });

  it('객체가 아닌 요청에는 로그가 없다', () => {
    expect(turnLogOf(undefined)).toBeUndefined();
    expect(turnLogOf('request')).toBeUndefined();
    expect(() => attachTurnLog(undefined)).toThrow(TypeError);
  });
});
