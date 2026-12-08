import { describeError } from './safe-error.js';

const MARKER = '비밀-일기-내용';

class DatabaseError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly detail: string,
    readonly where: string,
  ) {
    super(message);
    this.name = 'DatabaseError';
  }
}

class DrizzleQueryError extends Error {
  constructor(
    readonly query: string,
    readonly params: unknown[],
    cause: unknown,
  ) {
    super(`Failed query: ${query}\nparams: ${JSON.stringify(params)}`, { cause });
    this.name = 'DrizzleQueryError';
  }
}

describe('describeError', () => {
  it('이름과 cause 사슬의 DB 오류 코드만 남기고 내용은 뺀다', () => {
    const cause = new DatabaseError(
      `unsupported Unicode escape sequence near ${MARKER}`,
      '22P05',
      `Failing row contains (1, ${MARKER})`,
      `JSON data, line 1: ${MARKER}`,
    );
    const error = new DrizzleQueryError(`insert into messages values ($1) -- ${MARKER}`, [MARKER], cause);

    const described = describeError(error);

    expect(described).toBe('DrizzleQueryError (22P05)');
    expect(described).not.toContain(MARKER);
  });

  it('코드가 오류 자체에 있으면 그것을 쓴다', () => {
    expect(describeError(new DatabaseError(MARKER, '23505', MARKER, MARKER))).toBe('DatabaseError (23505)');
  });

  it('코드가 없으면 이름만', () => {
    expect(describeError(new TypeError(MARKER))).toBe('TypeError');
  });

  it('SQLSTATE 모양이 아닌 code는 쓰지 않는다', () => {
    const error = Object.assign(new Error(MARKER), { code: MARKER });
    expect(describeError(error)).toBe('Error');
  });

  it('Error가 아닌 값은 그 타입만', () => {
    expect(describeError(MARKER)).toBe('string');
    expect(describeError({ message: MARKER })).toBe('object');
    expect(describeError(undefined)).toBe('undefined');
  });

  it('순환하는 cause에서도 멈춘다', () => {
    const a = new Error(MARKER);
    const b = new Error(MARKER, { cause: a });
    Object.assign(a, { cause: b });
    expect(describeError(a)).toBe('Error');
  });
});
