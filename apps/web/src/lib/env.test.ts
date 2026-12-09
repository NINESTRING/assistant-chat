import { afterEach, describe, expect, it, vi } from 'vitest';
import { env, loadEnv } from './env';

const valid = {
  OIDC_ISSUER: 'https://idp.test/application/o/assistant/',
  OIDC_CLIENT_ID: 'assistant-chat',
  SESSION_SECRET: 's'.repeat(32),
};

describe('loadEnv', () => {
  it('필수 값이 없으면 변수 이름을 말한다', () => {
    const secret = 'too-short-secret-value';
    let message = '';
    try {
      loadEnv({ ...valid, SESSION_SECRET: secret, OIDC_CLIENT_ID: undefined });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('SESSION_SECRET');
    expect(message).toContain('OIDC_CLIENT_ID');
    expect(message).not.toContain(secret);
  });

  it('31자 SESSION_SECRET은 거부', () => {
    expect(() => loadEnv({ ...valid, SESSION_SECRET: 's'.repeat(31) })).toThrow(/SESSION_SECRET/);
    expect(loadEnv(valid).SESSION_SECRET).toBe('s'.repeat(32));
  });

  it('기본 주소', () => {
    const env = loadEnv(valid);
    expect(env.API_URL).toBe('http://localhost:3000');
    expect(env.APP_URL).toBe('http://localhost:3001');
  });
});

describe('env', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // 이 파일이 env.ts를 불러온 것 자체가 import 시점에 검사하지 않는다는 증거다.
  it('처음 읽을 때 process.env를 검사한다', () => {
    vi.stubEnv('SESSION_SECRET', 'short');
    expect(() => env.API_URL).toThrow(/SESSION_SECRET/);
  });
});
