// `server-only`를 붙이지 않는다: Next 밖에서 세션 쿠키를 봉하는 스크립트도 이 모듈을 불러야 한다.
// 앱 코드는 `server-only`가 붙은 ./env로 불러온다.
import { z } from 'zod';

export const envSchema = z.object({
  API_URL: z.url().default('http://localhost:3000'), // apps/api 주소
  APP_URL: z.url().default('http://localhost:3001'), // 이 앱의 공개 주소: 리다이렉트 주소와 Origin 검사의 기준
  OIDC_ISSUER: z.url(), // apps/api의 OIDC_ISSUER와 같은 값
  OIDC_CLIENT_ID: z.string().min(1), // apps/api의 OIDC_AUDIENCE와 같은 값
  SESSION_SECRET: z.string().min(32), // 쿠키 암호화 키
});

export type Env = z.infer<typeof envSchema>;

/** 검사에 실패하면 변수 이름만 담은 오류를 던진다. 값은 비밀일 수 있어 오류 문구에 넣지 않는다. */
export function loadEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))].sort();
    throw new Error(`환경변수가 없거나 올바르지 않습니다: ${names.join(', ')}`);
  }
  return result.data;
}

let loaded: Env | undefined;

/**
 * `loadEnv(process.env)`를 처음 읽을 때 한 번 한다. import만으로는 검사하지 않아서 환경변수 없이도
 * `next build`가 되고 테스트가 이 모듈을 불러올 수 있다.
 */
export const env: Env = new Proxy({} as Env, {
  get(_target, key) {
    loaded ??= loadEnv(process.env);
    return loaded[key as keyof Env];
  },
});
