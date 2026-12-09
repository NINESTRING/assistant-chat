import 'server-only';
import { apiFetch } from './api';
import { env } from './env';
import { errorLabel } from './error-label';
import { getSession, type Session } from './session';

// 브라우저가 부르는 같은 출처 `/api/*` 경로의 본체. 세션의 액세스 토큰을 붙여 apps/api로 넘긴다.
// 브라우저의 헤더(Cookie, Authorization 등)는 넘기지 않고, upstream의 헤더도 필요한 것만 돌려준다:
// 토큰은 서버 안에서만 쓰고 응답에 실리지 않는다. 경로 파일은 이 함수를 한 줄로 부른다.

/** 요청 본문 상한. 한글 3만 자 메시지(UTF-8 약 9만 바이트)가 넉넉히 들어간다. */
export const MAX_BODY_BYTES = 200 * 1024;

export interface BffDeps {
  /** 지금 요청의 세션. 운영에서는 next/headers 쿠키를 읽는 `getSession`, 테스트에서는 가짜 */
  getSession: () => Promise<Session | null>;
}

export const bffDeps: BffDeps = { getSession };

export interface ForwardOptions {
  /** 응답 본문(서버 전송 이벤트)을 버퍼링하지 않고 흘려보내고, 브라우저가 끊으면 upstream 요청도 끊는다 */
  stream?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

const errorResponse = (status: number, error: string) => Response.json({ error }, { status });

/**
 * BFF의 모든 응답에 `Cache-Control: no-store`: 개인 데이터라 브라우저(뒤로 가기 캐시 포함)와 중간 캐시에 남기지 않는다.
 * 이미 정한 것(스트림)은 그대로 둔다.
 */
function noStore(response: Response): Response {
  if (!response.headers.has('cache-control')) response.headers.set('cache-control', 'no-store');
  return response;
}

/** 본문을 바이트로 읽는다. 상한을 넘으면 그 자리에서 읽기를 멈추고 null. Content-Length는 믿지 않고 실제 바이트를 센다. */
async function readBody(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!request.body) return new Uint8Array();
  const declared = Number(request.headers.get('content-length'));
  if (declared > MAX_BODY_BYTES) {
    await request.body.cancel();
    return null;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    total += chunk.value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(chunk.value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * 쓰지 않는 upstream 본문을 버린다. `body.cancel()`이 아니라 끝까지 읽는다: `next start`에서 `await body.cancel()`이
 * 끝나지 않아 API의 401에 BFF가 답하지 않고 멈췄다(e2e `/api/* 경로는 401로 바로 답한다`). Next가 서버의 fetch 응답을
 * 복제할 때 쓰는 tee는 두 갈래가 모두 취소되어야 cancel()이 끝나므로 그 탓으로 본다. 버리는 본문은 오류 JSON처럼 작다.
 */
async function discardBody(upstream: Response): Promise<void> {
  await upstream.arrayBuffer().catch(() => undefined);
}

/** upstream 헤더 중 브라우저에 줄 것만 고른다. Set-Cookie 등 나머지는 버린다. */
function pickHeaders(upstream: Response): Headers {
  const headers = new Headers();
  for (const name of ['content-type', 'retry-after-chat']) {
    const value = upstream.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return headers;
}

/**
 * 세션이 없으면 401, `GET`이 아닌데 Origin이 `APP_URL`의 출처와 정확히 같지 않으면(없어도) 403, 본문이 상한을 넘으면
 * 413. 그 밖에는 메서드, JSON 본문, 쿼리를 apps/api의 `path`로 넘기고 상태와 본문을 돌려준다. upstream의 401은
 * `{"error":"unauthorized"}`(브라우저는 로그인이 끝난 것으로 본다), 닿지 않거나 3xx면 502 `{"error":"unreachable"}`.
 * 모든 응답에 `Cache-Control: no-store`(스트림은 `no-cache, no-store, no-transform`).
 */
export async function forward(
  request: Request,
  path: string,
  options: ForwardOptions = {},
  deps: BffDeps = bffDeps,
): Promise<Response> {
  return noStore(await forwardUncached(request, path, options, deps));
}

async function forwardUncached(request: Request, path: string, options: ForwardOptions, deps: BffDeps): Promise<Response> {
  const session = await deps.getSession();
  if (!session) return errorResponse(401, 'unauthorized');
  if (request.method !== 'GET' && request.headers.get('origin') !== new URL(env.APP_URL).origin) {
    return errorResponse(403, 'forbidden');
  }

  let body: Uint8Array<ArrayBuffer>;
  try {
    const read = await readBody(request);
    if (read === null) return errorResponse(413, 'payload_too_large');
    body = read;
  } catch {
    // 브라우저가 본문을 다 보내기 전에 끊은 경우
    return errorResponse(400, 'bad_request');
  }

  let upstream: Response;
  try {
    upstream = await apiFetch(`${path}${new URL(request.url).search}`, {
      method: request.method,
      accessToken: session.accessToken,
      ...(body.byteLength > 0 && { body, headers: { 'content-type': 'application/json' } }),
      // 스트림만: 브라우저가 끊으면(Next가 request.signal을 abort) upstream 연결도 끊어 모델 호출을 멈춘다.
      ...(options.stream && { signal: request.signal }),
    });
  } catch (error) {
    return unreachable(request, error);
  }

  if (upstream.status === 401) {
    await discardBody(upstream);
    return errorResponse(401, 'unauthorized');
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    // apiFetch는 리다이렉트를 따라가지 않는다. API는 3xx를 주지 않으니 앞단이 끼어든 것이다: 닿지 않은 것으로 본다.
    await discardBody(upstream);
    console.error('API 호출 실패', `HTTP ${upstream.status}`);
    return errorResponse(502, 'unreachable');
  }

  if (options.stream && upstream.ok && upstream.body) {
    // 변환 없이 그대로 흘려보낸다. no-transform: Next의 gzip(compression 미들웨어)이 이 응답을 건너뛴다(Cache-Control에
    // no-transform 낱말이 있는지만 본다: no-store를 더해도 건너뛴다). X-Accel-Buffering: 앞단 nginx가 버퍼링하지 않게 한다.
    const headers = pickHeaders(upstream);
    headers.set('cache-control', 'no-cache, no-store, no-transform');
    headers.set('x-accel-buffering', 'no');
    return new Response(upstream.body, { status: upstream.status, headers });
  }

  if (NULL_BODY_STATUSES.has(upstream.status)) {
    await discardBody(upstream);
    // 본문이 있는 Response를 이 상태로 만들면 던진다.
    return new Response(null, { status: upstream.status, headers: pickHeaders(upstream) });
  }

  try {
    const payload = await upstream.arrayBuffer();
    return new Response(payload, { status: upstream.status, headers: pickHeaders(upstream) });
  } catch (error) {
    return unreachable(request, error);
  }
}

function unreachable(request: Request, error: unknown): Response {
  // 브라우저가 먼저 끊어 abort된 것은 받을 사람이 없으니 기록하지 않는다. 기록은 오류 종류만(주소와 토큰 없이).
  if (!request.signal.aborted) console.error('API 호출 실패', errorLabel(error));
  return errorResponse(502, 'unreachable');
}

/** `[id]` 경로용. uuid 모양이 아니면 API를 부르지 않고 404. 맞으면 `/conversations/:id{suffix}`로 넘긴다. */
export async function forwardConversation(
  request: Request,
  params: Promise<{ id: string }>,
  suffix = '',
  options: ForwardOptions = {},
  deps: BffDeps = bffDeps,
): Promise<Response> {
  const { id } = await params;
  if (!UUID.test(id)) return noStore(errorResponse(404, 'not_found'));
  return forward(request, `/conversations/${id}${suffix}`, options, deps);
}
