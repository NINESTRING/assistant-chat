import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { assertTestDatabase } from '../../api/src/database/local-only';
import { startIssuer, type TestIssuer } from '../../api/test/support/issuer';
import { cleanup, seed } from './support/db';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  API_PORT,
  API_URL,
  APP_URL,
  CLIENT_ID,
  DATABASE_URL,
  OWNER,
  WEB_PORT,
} from './support/stack-config';

// 스택 전체를 띄운다: 테스트 발급자(https, 이 프로세스 안), apps/api(가짜 모델, assistant_test), apps/web(프로덕션 빌드).
// 브라우저에는 로그인 화면을 거치지 않고 테스트 키로 서명한 토큰을 봉한 `ac_session` 쿠키를 넣는다(fixtures.ts).
// 띄운 것은 모두 돌려주는 정리 함수(전역 teardown)가 내린다. 준비 도중에 실패해도 그때까지 띄운 것을 내리고 던진다.

const execFileAsync = promisify(execFile);
const WEB_DIR = resolve(import.meta.dirname, '..');
const API_DIR = resolve(WEB_DIR, '../api');
const REPO_DIR = resolve(WEB_DIR, '../..');
const LOG_DIR = join(WEB_DIR, 'test-results', 'stack-logs');

/** 누군가 그 포트에서 듣고 있으면 true. IPv4와 IPv6 루프백을 모두 본다(`next dev`는 `::`에서 듣는다). */
async function portInUse(port: number): Promise<boolean> {
  const tryHost = (host: string) =>
    new Promise<boolean>((done) => {
      const socket = connect({ port, host });
      socket.once('connect', () => {
        socket.destroy();
        done(true);
      });
      socket.once('error', () => done(false));
    });
  const results = await Promise.all([tryHost('127.0.0.1'), tryHost('::1')]);
  return results.some(Boolean);
}

async function assertPortsFree(): Promise<void> {
  for (const [name, port] of [
    ['API', API_PORT],
    ['웹', WEB_PORT],
  ] as const) {
    if (await portInUse(port)) {
      throw new Error(
        `e2e 준비 실패: ${name} 포트(${port})를 이미 다른 프로세스가 쓰고 있습니다. ` +
          `\`lsof -iTCP:${port} -sTCP:LISTEN\`으로 확인하고 내린 뒤 다시 실행하세요.`,
      );
    }
  }
}

/** 테스트 발급자의 자체 서명 인증서(127.0.0.1, 하루). 웹(openid-client)이 http 발급자를 거부해서 https로 띄운다. */
async function makeCertificate(dir: string): Promise<{ key: string; cert: string; certPath: string }> {
  const keyPath = join(dir, 'issuer-key.pem');
  const certPath = join(dir, 'issuer-cert.pem');
  await execFileAsync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
    '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1',
  ]);
  return { key: readFileSync(keyPath, 'utf8'), cert: readFileSync(certPath, 'utf8'), certPath };
}

function tail(path: string, lines = 40): string {
  try {
    return readFileSync(path, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch {
    return '(로그 없음)';
  }
}

/** 빌드처럼 끝나는 명령. 출력은 로그 파일로만 보내고, 실패하면 끝부분을 오류에 담는다. */
async function runToEnd(name: string, command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  const logPath = join(LOG_DIR, `${name}.log`);
  const log = createWriteStream(logPath);
  const child = spawn(command, args, { cwd: REPO_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  const code = await new Promise<number | null>((done) => child.once('close', done));
  await new Promise<void>((done) => log.end(done));
  if (code !== 0) throw new Error(`e2e 준비 실패: ${name}이(가) 코드 ${code}로 끝났습니다. ${logPath}\n${tail(logPath)}`);
}

interface Service {
  name: string;
  child: ChildProcess;
  logPath: string;
  exited: Promise<void>;
}

const running = new Set<Service>();

// 러너가 갑자기 끝나도 자식 프로세스 그룹을 남기지 않는다(정상 경로는 stopService).
process.once('exit', () => {
  for (const service of running) {
    try {
      process.kill(-service.child.pid!, 'SIGKILL');
    } catch {
      // 이미 끝났다
    }
  }
});

/** 계속 도는 서버. 자기 프로세스 그룹으로 띄워(detached) 내릴 때 그 자식까지 한꺼번에 내린다. */
function startService(name: string, args: string[], env: NodeJS.ProcessEnv): Service {
  const logPath = join(LOG_DIR, `${name}.log`);
  const log = createWriteStream(logPath, { flags: 'a' });
  const child = spawn(process.execPath, args, { cwd: REPO_DIR, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout!.pipe(log);
  child.stderr!.pipe(log);
  const service: Service = {
    name,
    child,
    logPath,
    exited: new Promise((done) => child.once('exit', () => done())),
  };
  running.add(service);
  void service.exited.then(() => running.delete(service));
  return service;
}

async function stopService(service: Service): Promise<void> {
  if (service.child.exitCode !== null || service.child.signalCode !== null) return;
  try {
    process.kill(-service.child.pid!, 'SIGTERM');
  } catch {
    return;
  }
  const timeout = new Promise<'timeout'>((done) => setTimeout(() => done('timeout'), 10_000).unref());
  if ((await Promise.race([service.exited, timeout])) === 'timeout') {
    try {
      process.kill(-service.child.pid!, 'SIGKILL');
    } catch {
      // 이미 끝났다
    }
    await service.exited;
  }
}

/** `url`이 `expected` 상태로 답할 때까지 기다린다. 그 전에 프로세스가 끝나면 로그 끝부분과 함께 실패한다. */
async function waitUntilReady(service: Service, url: string, expected: number, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let exited = false;
  void service.exited.then(() => (exited = true));
  while (Date.now() < deadline) {
    if (exited) throw new Error(`e2e 준비 실패: ${service.name}이(가) 뜨기 전에 끝났습니다. ${service.logPath}\n${tail(service.logPath)}`);
    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status === expected) return;
    } catch {
      // 아직 듣지 않는다
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`e2e 준비 실패: ${service.name}이(가) ${timeoutMs / 1000}초 안에 뜨지 않았습니다. ${service.logPath}\n${tail(service.logPath)}`);
}

function baseEnv(): NodeJS.ProcessEnv {
  // 러너의 환경을 물려주되 이 스위트가 정하는 값과 테스트 전용 값은 뺀다(각 서비스에 필요한 것만 다시 넣는다).
  // NO_COLOR: 서비스 로그 파일에 색 코드가 섞이지 않게.
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  for (const key of Object.keys(env)) {
    if (key.startsWith('E2E_') || key.startsWith('OIDC_') || ['SESSION_SECRET', 'API_URL', 'APP_URL', 'DATABASE_URL', 'NODE_ENV', 'PORT'].includes(key)) {
      delete env[key];
    }
  }
  return env;
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  // DB에 닿는 어떤 일보다 먼저: assistant_test가 아니면 여기서 멈춘다.
  assertTestDatabase(DATABASE_URL);
  await assertPortsFree();

  const cleanups: (() => Promise<void>)[] = [];
  const teardown = async () => {
    const errors: unknown[] = [];
    for (const step of cleanups.reverse()) {
      try {
        await step();
      } catch (error) {
        errors.push(error);
      }
    }
    cleanups.length = 0;
    if (errors.length > 0) throw new AggregateError(errors, 'e2e 정리 중 오류');
  };

  try {
    mkdirSync(LOG_DIR, { recursive: true });
    const tmp = mkdtempSync(join(tmpdir(), 'assistant-chat-e2e-'));
    cleanups.push(async () => rmSync(tmp, { recursive: true, force: true }));

    const env = baseEnv();
    // 둘 다 지금 코드로 빌드한다: 웹은 `next dev`가 아니라 프로덕션 빌드(`next start`)로 확인한다.
    await Promise.all([
      runToEnd('api-build', 'pnpm', ['--filter', 'api', 'build'], env),
      runToEnd('web-build', 'pnpm', ['--filter', 'web', 'build'], env),
    ]);
    await assertPortsFree(); // 빌드하는 동안 누가 포트를 잡았을 수 있다

    // 지난 실행이 중간에 죽어 남긴 행이 있으면 먼저 지운다. 끝나면 다시 지운다.
    await cleanup();
    cleanups.push(async () => {
      const removed = await cleanup();
      console.log(`[e2e] ${OWNER}의 행을 지웠습니다: ${JSON.stringify(removed)}`);
    });
    await seed();

    const { key, cert, certPath } = await makeCertificate(tmp);
    const issuer: TestIssuer = await startIssuer({ tls: { key, cert } });
    cleanups.push(() => issuer.close());

    const sessionSecret = randomBytes(32).toString('hex');
    const apiEnv: NodeJS.ProcessEnv = {
      ...env,
      NODE_ENV: 'development',
      PORT: String(API_PORT),
      DATABASE_URL,
      OIDC_ISSUER: issuer.issuer,
      OIDC_JWKS_URL: issuer.jwksUrl,
      OIDC_AUDIENCE: CLIENT_ID,
      // 테스트 발급자의 typ은 Authentik과 같은 JWT다.
      OIDC_TOKEN_TYPE: 'JWT',
      AI_MODEL: 'fake',
      // 발급자의 자체 서명 인증서를 믿게 한다(JWKS·토큰 엔드포인트가 https).
      NODE_EXTRA_CA_CERTS: certPath,
    };
    const webEnv: NodeJS.ProcessEnv = {
      ...env,
      NODE_ENV: 'production',
      API_URL,
      APP_URL,
      OIDC_ISSUER: issuer.issuer,
      OIDC_CLIENT_ID: CLIENT_ID,
      SESSION_SECRET: sessionSecret,
      NODE_EXTRA_CA_CERTS: certPath,
    };

    // apps/api는 저장소 루트에서 띄운다: ConfigModule이 현재 디렉터리의 .env(개발자의 실제 설정)를 읽지 않게.
    const startApi = async () => {
      const service = startService('api', [join(API_DIR, 'dist', 'main.js')], apiEnv);
      await waitUntilReady(service, `${API_URL}/health/live`, 200);
      return service;
    };
    let api = await startApi();
    cleanups.push(() => stopService(api));

    const web = startService(
      'web',
      [join(WEB_DIR, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', WEB_DIR, '-p', String(WEB_PORT), '-H', '127.0.0.1'],
      webEnv,
    );
    cleanups.push(() => stopService(web));
    await waitUntilReady(web, `${APP_URL}/login`, 200);

    // 테스트(워커 프로세스)가 이 프로세스에 부탁하는 일: API 내리기·올리기, 갱신용 토큰 받기, 갱신 횟수 보기.
    const control: Server = createServer((req, res) => {
      const reply = (status: number, body: unknown) =>
        res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      void (async () => {
        try {
          if (req.method !== 'POST') return reply(405, {});
          switch (req.url) {
            case '/api/stop':
              await stopService(api);
              return reply(200, {});
            case '/api/start':
              api = await startApi();
              return reply(200, {});
            case '/tokens/near-expiry':
              // 이미 만료된 액세스 토큰과 한 번 쓸 수 있는 리프레시 토큰: 갱신 없이 그리면 API가 401을 준다.
              return reply(200, {
                accessToken: await issuer.token({ sub: OWNER, exp: Math.floor(Date.now() / 1000) - 120 }),
                refreshToken: issuer.refreshToken(OWNER),
              });
            case '/issuer/refreshes':
              return reply(200, { count: issuer.refreshes() });
            default:
              return reply(404, {});
          }
        } catch (error) {
          reply(500, { error: error instanceof Error ? error.message : String(error) });
        }
      })();
    });
    await new Promise<void>((done) => control.listen(0, '127.0.0.1', done));
    cleanups.push(() => new Promise<void>((done) => control.close(() => done())));

    // 워커 프로세스로 넘어가는 값. 세션 쿠키를 봉하는 session-cookie.ts(env-core)가 이 세 변수를 읽는다.
    process.env.SESSION_SECRET = sessionSecret;
    process.env.OIDC_ISSUER = issuer.issuer;
    process.env.OIDC_CLIENT_ID = CLIENT_ID;
    process.env.APP_URL = APP_URL;
    process.env.E2E_CONTROL_URL = `http://127.0.0.1:${(control.address() as AddressInfo).port}`;
    process.env.E2E_ACCESS_TOKEN = await issuer.token({ sub: OWNER, ttl: ACCESS_TOKEN_TTL_SECONDS });
  } catch (error) {
    await teardown().catch((cleanupError: unknown) => console.error('[e2e] 정리 실패', cleanupError));
    throw error;
  }
  return teardown;
}
