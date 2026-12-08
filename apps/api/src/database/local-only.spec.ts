import { assertLocalDatabase, assertTestDatabase } from './local-only.js';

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

  it('postgres:와 postgresql: 말고는 거부한다', () => {
    // node-postgres reads a `socket:` URL's path as a unix socket directory and `db` as the database: the host
    // `localhost` means nothing there.
    expect(() => assertLocalDatabase('socket://localhost/var/run?db=x')).toThrow('로컬 DB 전용');
    expect(() => assertLocalDatabase('http://localhost/assistant')).toThrow('로컬 DB 전용');
    expect(() => assertLocalDatabase('postgresql://postgres:pw@localhost/assistant')).not.toThrow();
  });

  it('오류 메시지에 비밀번호를 담지 않는다', () => {
    expect(() => assertLocalDatabase('postgres://postgres:s3cret@assistant-db.thatsmycodename.com/assistant')).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('s3cret') }),
    );
  });
});

describe('assertTestDatabase', () => {
  it.each([
    'postgres://u:p@localhost:5432/assistant_test',
    'postgresql://u:p@127.0.0.1/other_test',
    'postgres://u:p@localhost:5432/assistant_migrations_0a1b2c3d',
  ])('로컬의 테스트용 DB는 통과한다: %s', (url) => {
    expect(() => assertTestDatabase(url)).not.toThrow();
  });

  it.each([
    // A production database forwarded to this machine has a production name.
    'postgres://u:p@localhost:5432/assistant',
    'postgres://u:p@localhost:5432/assistant_test_copy',
    'postgres://u:p@localhost:5432/test',
    'postgres://u:p@localhost:5432/',
    'postgres://u:p@localhost:5432',
    // The database name in the query is overridden by node-postgres with the path's: still `assistant`.
    'postgres://u:p@localhost:5432/assistant?database=assistant_test',
    // A path node-postgres can't decode.
    'postgres://u:p@localhost:5432/%E0_test',
  ])('테스트용 이름이 아니면 거부한다: %s', (url) => {
    expect(() => assertTestDatabase(url)).toThrow('테스트 DB 전용');
  });

  it('로컬이 아니면 이름이 맞아도 거부한다', () => {
    expect(() => assertTestDatabase('postgres://u:p@db.example.invalid/assistant_test')).toThrow('로컬 DB 전용');
    expect(() => assertTestDatabase('postgres://u:p@localhost/assistant_test?host=db.example.invalid')).toThrow(
      '로컬 DB 전용',
    );
    expect(() => assertTestDatabase('socket://localhost/var/run?db=assistant_test')).toThrow('로컬 DB 전용');
  });

  it('오류 메시지에 URL을 담지 않는다', () => {
    expect(() => assertTestDatabase('postgres://u:s3cret@localhost/assistant')).toThrow(
      expect.objectContaining({ message: expect.not.stringMatching(/s3cret|postgres:\/\//) }),
    );
  });
});
