import { stripNul } from './sanitize.js';

describe('stripNul', () => {
  it('중첩된 문자열에서 NUL을 지운다', () => {
    const turn = [
      { role: 'assistant', content: '널\u0000문자' },
      {
        role: 'assistant',
        content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'write-diary', input: { content: 'a\u0000b', tags: ['x\u0000'] } }],
      },
      { role: 'tool', content: [{ type: 'tool-result', output: { type: 'json', value: { nested: [[{ deep: '\u0000\u0000' }]] } } }] },
    ];

    expect(stripNul(turn)).toEqual([
      { role: 'assistant', content: '널문자' },
      {
        role: 'assistant',
        content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'write-diary', input: { content: 'ab', tags: ['x'] } }],
      },
      { role: 'tool', content: [{ type: 'tool-result', output: { type: 'json', value: { nested: [[{ deep: '' }]] } } }] },
    ]);
  });

  it('문자열이 아닌 값은 그대로 둔다', () => {
    const date = new Date('2026-12-09T00:00:00Z');
    const value = { n: 1, f: 1.5, b: false, nil: null, undef: undefined, date, list: [0, true, null] };

    const cleaned = stripNul(value);

    expect(cleaned).toEqual(value);
    expect(cleaned.date).toBe(date);
    expect('undef' in cleaned).toBe(true);
  });

  it('여섯 글자 \\u0000(역슬래시-u-0-0-0-0)는 NUL이 아니므로 그대로 둔다', () => {
    const literal = 'JSON으로 쓰면 \\u0000';
    expect(literal).toHaveLength('JSON으로 쓰면 '.length + 6);
    expect(stripNul({ text: literal })).toEqual({ text: literal });
  });

  it('객체 키의 NUL도 지운다', () => {
    // The model's tool input is JSON from the provider: a key may hold a NUL, which jsonb refuses as well.
    expect(stripNul({ 'ke\u0000y': { 'in\u0000ner': 'v' } })).toEqual({ key: { inner: 'v' } });
  });

  it('원본은 바꾸지 않는다', () => {
    const original = { text: 'a\u0000', list: ['b\u0000'] };
    stripNul(original);
    expect(original).toEqual({ text: 'a\u0000', list: ['b\u0000'] });
  });

  it('최상위 문자열도 지운다', () => {
    expect(stripNul('\u0000시작과 끝\u0000')).toBe('시작과 끝');
  });
});
