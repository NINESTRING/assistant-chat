/** The hosts of a database on this machine: the only ones that may be emptied or set up from scratch. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** The URL schemes node-postgres reads as a TCP host. `socket:` is a unix socket's directory, whatever its host. */
const TCP_PROTOCOLS = new Set(['postgres:', 'postgresql:']);

/**
 * Throws unless `url` points at a database on this machine. For the code that empties tables or applies
 * migrations without asking (`db:setup-local`, the e2e tests' startTestApp()): never the production database.
 * The message names the host only, never the URL, which holds the password.
 */
export function assertLocalDatabase(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('로컬 DB 전용: 데이터베이스 URL을 읽지 못했습니다.');
  }
  if (!TCP_PROTOCOLS.has(parsed.protocol)) {
    throw new Error('로컬 DB 전용: postgres:// 또는 postgresql:// URL만 됩니다.');
  }
  // node-postgres takes `host` from the query string over the URL's own host.
  if (parsed.searchParams.has('host') || parsed.searchParams.has('hostaddr')) {
    throw new Error('로컬 DB 전용: URL의 쿼리로 호스트를 지정할 수 없습니다.');
  }
  // `URL` keeps an IPv6 address in brackets, but leaves the case of a `postgres:` URL's host as written.
  const host = parsed.hostname.toLowerCase();
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`로컬 DB 전용: 호스트가 ${host || '(없음)'}입니다. localhost, 127.0.0.1, [::1]만 됩니다.`);
  }
}

/**
 * Throws unless `url` is a database on this machine named for tests: `…_test`, or one of the throwaway databases of
 * the migrations spec (`assistant_migrations_…`). For the code that empties tables (startTestApp()) or creates and
 * drops databases: a production database forwarded to localhost has the host of a local one, not its name.
 * The message never holds the URL nor the name.
 */
export function assertTestDatabase(url: string): void {
  assertLocalDatabase(url);
  // As node-postgres reads it: the path names the database, over a `database` in the query.
  let name: string;
  try {
    name = decodeURI(new URL(url).pathname.slice(1));
  } catch {
    name = '';
  }
  if (!(name.endsWith('_test') || name.startsWith('assistant_migrations_'))) {
    throw new Error('테스트 DB 전용: 데이터베이스 이름이 _test로 끝나야 합니다.');
  }
}
