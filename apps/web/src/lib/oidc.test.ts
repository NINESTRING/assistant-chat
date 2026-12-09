import { describe, expect, it } from 'vitest';
import { toSession } from './oidc';

describe('toSession', () => {
  const now = 1_800_000_000;

  it('expires_in을 유닉스 초 만료 시각으로 바꾼다', () => {
    expect(toSession({ access_token: 'at', refresh_token: 'rt', expires_in: 300 }, undefined, now)).toEqual({
      accessToken: 'at',
      refreshToken: 'rt',
      expiresAt: now + 300,
    });
  });

  it('갱신 응답에 새 리프레시 토큰이 없으면 이전 것을 유지한다', () => {
    expect(toSession({ access_token: 'at2', expires_in: 300 }, 'old-rt', now).refreshToken).toBe('old-rt');
  });

  it('새 리프레시 토큰이 있으면 그것을 쓴다', () => {
    expect(toSession({ access_token: 'at2', refresh_token: 'new-rt', expires_in: 300 }, 'old-rt', now).refreshToken).toBe('new-rt');
  });

  it('리프레시 토큰을 하나도 얻지 못하면 토큰 없이 고정 문구로 실패한다', () => {
    expect(() => toSession({ access_token: 'secret-at', expires_in: 300 }, undefined, now)).toThrow(
      new Error('토큰 응답에 refresh_token이 없습니다'),
    );
  });

  it('expires_in이 없으면 토큰 없이 고정 문구로 실패한다', () => {
    expect(() => toSession({ access_token: 'secret-at', refresh_token: 'rt' }, undefined, now)).toThrow(
      new Error('토큰 응답에 expires_in이 없습니다'),
    );
  });
});
