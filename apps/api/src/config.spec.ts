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
