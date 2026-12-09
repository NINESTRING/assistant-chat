import 'server-only';
import { redirect } from 'next/navigation';
import { env } from './env';
import { requireAccessToken } from './session';

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: 'unreachable' | 'error' }; // unreachable: 연결 실패·시간 초과·3xx·5xx, error: 그 밖의 4xx

/** 페이지 렌더를 붙잡는 가장 긴 시간. API가 멈춰도 페이지는 이 시간 뒤에 오류 문구를 보인다. */
const GET_TIMEOUT_MS = 15_000;

function buildUrl(path: string, params?: Record<string, string | number | undefined>): string {
  const url = new URL(path, env.API_URL);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/**
 * 서버에서 apps/api를 GET으로 부른다. 토큰, 쿼리 값이 든 URL, 응답 본문은 던지는 오류나 로그에 넣지 않는다:
 * 실패는 종류만 돌려준다.
 */
export async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
): Promise<ApiResult<T>> {
  const accessToken = await requireAccessToken();
  let response: Response;
  try {
    // no-store: apps/api의 응답을 캐시하지 않는다. redirect: 'manual'(기본은 따라감): 토큰을 단 요청이 API 밖으로 가지
    // 않게 3xx를 따라가지 않고 닿지 않은 것으로 본다.
    response = await fetch(buildUrl(path, params), {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(GET_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, kind: 'unreachable' };
  }
  // redirect()는 던져서 동작하므로 try 밖에서 부른다.
  if (response.status === 401) redirect('/login');
  if (response.status >= 500 || (response.status >= 300 && response.status < 400)) return { ok: false, kind: 'unreachable' };
  if (!response.ok) return { ok: false, kind: 'error' };
  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, kind: 'unreachable' };
  }
}

/** BFF 경로용: 토큰을 붙여 부르고 응답을 그대로 돌려준다(3xx도 따라가지 않고 그대로). 연결 실패는 호출한 쪽이 다룬다. */
export async function apiFetch(path: string, init: RequestInit & { accessToken: string }): Promise<Response> {
  const { accessToken, headers, ...rest } = init;
  const merged = new Headers(headers);
  merged.set('Authorization', `Bearer ${accessToken}`);
  // redirect: 'manual'은 apiGet과 같은 이유.
  return fetch(buildUrl(path), { ...rest, headers: merged, cache: 'no-store', redirect: 'manual' });
}
