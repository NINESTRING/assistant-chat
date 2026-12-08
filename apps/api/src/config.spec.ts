import { envSchema } from './config.js';

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/d', OIDC_ISSUER: 'https://idp.test/o/app/',
  OIDC_JWKS_URL: 'https://idp.test/o/app/jwks/', OIDC_AUDIENCE: 'assistant-chat' };

it('fake 모델은 API 키 없이 통과한다', () => {
  expect(envSchema.parse({ ...base, AI_MODEL: 'fake' }).AI_MAX_OUTPUT_TOKENS).toBe(8000);
});
it('실제 모델은 API 키가 없으면 거부한다', () => {
  expect(() => envSchema.parse(base)).toThrow(/ANTHROPIC_API_KEY/);
});
it('운영에서는 fake 모델을 거부한다', () => {
  expect(() => envSchema.parse({ ...base, AI_MODEL: 'fake', NODE_ENV: 'production' })).toThrow(/AI_MODEL/);
});
it('OIDC_TOKEN_TYPE 기본값은 at+jwt다', () => {
  expect(envSchema.parse({ ...base, AI_MODEL: 'fake' }).OIDC_TOKEN_TYPE).toBe('at+jwt');
});
// @nestjs/config passes a line left empty in .env, such as `ANTHROPIC_API_KEY=` of .env.example, as ''.
it('빈 ANTHROPIC_API_KEY는 없는 것과 같다: fake 모델이면 통과한다', () => {
  expect(envSchema.parse({ ...base, AI_MODEL: 'fake', ANTHROPIC_API_KEY: '' }).ANTHROPIC_API_KEY).toBeUndefined();
});
it('빈 ANTHROPIC_API_KEY는 실제 모델에서 거부한다', () => {
  expect(() => envSchema.parse({ ...base, ANTHROPIC_API_KEY: '' })).toThrow(/ANTHROPIC_API_KEY/);
});
it('빈 OIDC_TOKEN_TYPE은 기본값 at+jwt다', () => {
  expect(envSchema.parse({ ...base, AI_MODEL: 'fake', OIDC_TOKEN_TYPE: '' }).OIDC_TOKEN_TYPE).toBe('at+jwt');
});
it('OIDC_TOKEN_TYPE을 주면 그 값이다', () => {
  expect(envSchema.parse({ ...base, AI_MODEL: 'fake', OIDC_TOKEN_TYPE: 'JWT' }).OIDC_TOKEN_TYPE).toBe('JWT');
});
