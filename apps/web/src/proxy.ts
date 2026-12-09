import { proxyWith } from './lib/auth-proxy';
import { refreshTokens } from './lib/oidc';

// 세션 검사와 토큰 갱신. 본체는 lib/auth-proxy.ts에 있고, 여기서는 진짜 IdP로 갱신하는 함수를 끼운다.
// 런타임은 Next 16 기본인 Node.js다(`runtime` 설정은 proxy에서 쓸 수 없다): 갱신 단일 실행 맵이 요청 사이에 유지된다.
export const proxy = proxyWith(refreshTokens);

export const config = {
  // Next의 정적 파일만 뺀다. `/api/*`는 빼지 않는다(세션이 없으면 401 JSON). `/login`, `/auth/*`는 matcher가 아니라
  // proxy 안에서 정확한 경로로 거른다: 접두어 정규식은 `/login-anything` 같은 경로를 함께 빼기 쉽다.
  matcher: ['/((?!_next/static/|_next/image$|favicon\\.ico$).*)'],
};
