/** The hosts of a database on this machine: the only ones that may be emptied or set up from scratch. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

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
