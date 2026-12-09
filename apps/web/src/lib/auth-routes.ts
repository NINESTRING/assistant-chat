import 'server-only';
import { sealData, unsealData } from 'iron-session';
import { after, NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { env } from './env';
import { errorLabel } from './error-label';
import { exchangeCode, revokeRefreshToken, startLogin, type LoginStart } from './oidc';
import { SESSION_COOKIE, isSecureAppUrl, sealSessionCookie, sessionCookieOptions, unsealSession, type Session } from './session-cookie';

// /auth/login, /auth/callback, /auth/logout의 본체. 경로 파일은 이 함수에 진짜 OIDC 함수를 넘기고,
// 테스트는 가짜를 넘긴다. 쿠키는 `request.cookies`와 `response.cookies`로만 다룬다(next/headers 없음).

export const LOGIN_COOKIE = 'ac_login';
const LOGIN_TTL_SECONDS = 600;

export interface AuthDeps {
  startLogin: () => Promise<LoginStart>;
  exchangeCode: (callbackSearch: string, checks: { state: string; codeVerifier: string }) => Promise<Session>;
  revokeRefreshToken: (refreshToken: string) => Promise<void>;
  /** 응답을 보낸 뒤에 할 일. 운영에서는 Next의 `after` */
  defer: (task: () => Promise<void>) => void;
}

export const authDeps: AuthDeps = {
  startLogin,
  exchangeCode,
  revokeRefreshToken,
  defer: (task) => after(task),
};

const loginStateSchema = z.object({ state: z.string().min(1), codeVerifier: z.string().min(1) });

function loginCookieOptions(maxAge: number) {
  // 경로를 /auth로 좁힌다: 콜백에서만 필요하다. SameSite=Lax여야 IdP에서 돌아오는 최상위 GET에 실린다.
  return { httpOnly: true, sameSite: 'lax' as const, secure: isSecureAppUrl(), path: '/auth', maxAge };
}

function redirectTo(path: string, status: 302 | 303): NextResponse {
  // 요청이 들어온 주소(리버스 프록시 뒤에서는 내부 주소)가 아니라 공개 주소 기준.
  return NextResponse.redirect(new URL(path, env.APP_URL), status);
}

/** 로그인 뒤에는 늘 `/`로 간다. 돌아갈 주소를 쿼리로 받지 않아 열린 리다이렉트가 생기지 않는다. */
export async function handleLogin(_request: NextRequest, deps: AuthDeps): Promise<NextResponse> {
  try {
    const { url, state, codeVerifier } = await deps.startLogin();
    const sealed = await sealData({ state, codeVerifier }, { password: env.SESSION_SECRET, ttl: LOGIN_TTL_SECONDS });
    const response = NextResponse.redirect(url, 302);
    response.cookies.set(LOGIN_COOKIE, sealed, loginCookieOptions(LOGIN_TTL_SECONDS));
    return response;
  } catch (error) {
    console.error('로그인 시작 실패', errorLabel(error));
    return redirectTo('/login?error=1', 302);
  }
}

async function readLoginState(request: NextRequest): Promise<z.infer<typeof loginStateSchema> | null> {
  const raw = request.cookies.get(LOGIN_COOKIE)?.value;
  if (!raw) return null;
  const data = await unsealData<unknown>(raw, { password: env.SESSION_SECRET, ttl: LOGIN_TTL_SECONDS });
  const parsed = loginStateSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/**
 * 어느 결과든 `ac_login`을 지운다. 실패는 모두 `/login?error=1` 하나로 보내고 이유를 화면에 쓰지 않는다. 단, 세션 쿠키가
 * 브라우저 한도를 넘는 것만 `/login?error=cookie`: 다시 로그인해도 같아서 사람이 알아야 한다.
 */
export async function handleCallback(request: NextRequest, deps: AuthDeps): Promise<NextResponse> {
  const response = await completeLogin(request, deps);
  response.cookies.set(LOGIN_COOKIE, '', loginCookieOptions(0));
  return response;
}

async function completeLogin(request: NextRequest, deps: AuthDeps): Promise<NextResponse> {
  const failed = () => redirectTo('/login?error=1', 302);
  const login = await readLoginState(request);
  const params = request.nextUrl.searchParams;
  // state가 다르거나 IdP가 error를 돌려줬으면 토큰 엔드포인트를 부르지 않는다.
  if (!login || params.get('state') !== login.state || params.has('error') || !params.get('code')) return failed();

  let session: Session;
  try {
    session = await deps.exchangeCode(request.nextUrl.search, login);
  } catch (error) {
    console.error('로그인 콜백 실패', errorLabel(error));
    return failed();
  }
  const sealed = await sealSessionCookie(session);
  if (sealed === null) return redirectTo('/login?error=cookie', 302);
  const response = redirectTo('/', 302);
  response.cookies.set(SESSION_COOKIE, sealed, sessionCookieOptions);
  return response;
}

/**
 * Origin이 `APP_URL`의 출처와 정확히 같을 때만 로그아웃한다(없으면 403). 리프레시 토큰 폐기는 응답 뒤에 해 보고,
 * 실패해도 로그아웃은 끝난다: 쿠키가 지워지면 이 브라우저에서는 토큰을 다시 쓸 수 없다.
 */
export async function handleLogout(request: NextRequest, deps: AuthDeps): Promise<NextResponse> {
  if (request.headers.get('origin') !== new URL(env.APP_URL).origin) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const session = await unsealSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    const { refreshToken } = session;
    deps.defer(async () => {
      try {
        await deps.revokeRefreshToken(refreshToken);
      } catch (error) {
        console.error('리프레시 토큰 폐기 실패', errorLabel(error));
      }
    });
  }

  const response = redirectTo('/login', 303);
  response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  return response;
}
