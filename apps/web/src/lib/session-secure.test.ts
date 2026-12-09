import { describe, expect, it, vi } from 'vitest';
import { sessionCookieOptions } from './session-cookie';

// env는 파일마다 한 번 읽고 캐시하므로 https 주소는 따로 파일을 둔다.
vi.stubEnv('OIDC_ISSUER', 'https://idp.test/application/o/assistant/');
vi.stubEnv('OIDC_CLIENT_ID', 'assistant-chat');
vi.stubEnv('SESSION_SECRET', 'k'.repeat(32));
vi.stubEnv('APP_URL', 'https://chat.example.test');

describe('sessionCookieOptions', () => {
  it('APP_URL이 https면 Secure', () => {
    expect(sessionCookieOptions.secure).toBe(true);
    expect({ ...sessionCookieOptions, maxAge: 0 }.secure).toBe(true);
  });
});
