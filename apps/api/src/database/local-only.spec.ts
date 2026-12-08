import { assertLocalDatabase } from './local-only.js';

describe('assertLocalDatabase', () => {
  it.each([
    'postgres://postgres:pw@localhost:5432/assistant',
    'postgres://postgres:pw@localhost:5433/assistant_test',
    'postgresql://postgres:pw@127.0.0.1/assistant',
    'postgres://postgres:pw@[::1]:5433/assistant',
    'postgres://postgres:pw@LOCALHOST:5432/assistant',
  ])('로컬 호스트는 통과한다: %s', (url) => {
    expect(() => assertLocalDatabase(url)).not.toThrow();
  });

  it.each([
    'postgres://postgres:pw@assistant-db.thatsmycodename.com:5432/assistant',
    'postgres://postgres:pw@localhost.thatsmycodename.com/assistant',
    'postgres://postgres:pw@127.0.0.2/assistant',
    'postgres://postgres:pw@10.0.0.5/assistant',
    'postgres://postgres:pw@db/assistant',
  ])('그 밖의 호스트는 거부한다: %s', (url) => {
    expect(() => assertLocalDatabase(url)).toThrow('로컬 DB 전용');
  });

  it('URL이 아니면 거부한다', () => {
    expect(() => assertLocalDatabase('not a url')).toThrow('로컬 DB 전용');
    expect(() => assertLocalDatabase('')).toThrow('로컬 DB 전용');
  });

  it('호스트가 없거나 쿼리로 호스트를 바꾸는 URL은 거부한다', () => {
    // node-postgres reads `host` from the query string, over the URL's host: a socket path or another server.
    expect(() => assertLocalDatabase('postgres://postgres:pw@localhost/assistant?host=assistant-db.thatsmycodename.com')).toThrow(
      '로컬 DB 전용',
    );
    expect(() => assertLocalDatabase('postgres:///assistant')).toThrow('로컬 DB 전용');
  });

  it('오류 메시지에 비밀번호를 담지 않는다', () => {
    expect(() => assertLocalDatabase('postgres://postgres:s3cret@assistant-db.thatsmycodename.com/assistant')).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('s3cret') }),
    );
  });
});
