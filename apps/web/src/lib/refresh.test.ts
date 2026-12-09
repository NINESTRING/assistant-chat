import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshSession } from './refresh';
import type { Session } from './session-cookie';

const old = (refreshToken: string): Session => ({ accessToken: 'old-access', refreshToken, expiresAt: 1_000 });
const fresh = (n: number): Session => ({ accessToken: `new-access-${n}`, refreshToken: `new-refresh-${n}`, expiresAt: 2_000 + n });

describe('refreshSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('동시 10건이 갱신을 한 번만 부른다', async () => {
    let resolve!: (session: Session) => void;
    const refresher = vi.fn(() => new Promise<Session>((r) => (resolve = r)));
    const calls = Array.from({ length: 10 }, () => refreshSession(old('rt-concurrent'), refresher));
    resolve(fresh(1));
    const results = await Promise.all(calls);
    expect(refresher).toHaveBeenCalledTimes(1);
    expect(refresher).toHaveBeenCalledWith('rt-concurrent');
    expect(results.every((result) => result?.accessToken === 'new-access-1')).toBe(true);
  });

  it('갱신 실패는 null이고 다음 호출은 다시 시도한다', async () => {
    const refresher = vi.fn<(token: string) => Promise<Session>>()
      .mockRejectedValueOnce(new Error('invalid_grant'))
      .mockResolvedValueOnce(fresh(2));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await refreshSession(old('rt-fail'), refresher)).toBeNull();
    expect(await refreshSession(old('rt-fail'), refresher)).toEqual(fresh(2));
    expect(refresher).toHaveBeenCalledTimes(2);
  });

  it('실패 로그에는 고정 문구와 오류 이름·코드만 남는다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    class ResponseBodyError extends Error {
      name = 'ResponseBodyError';
      code = 'OAUTH_RESPONSE_BODY_ERROR';
    }
    await refreshSession(old('rt-log'), () => Promise.reject(new ResponseBodyError('body: rt-log secret')));
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).not.toContain('rt-log');
    expect(error.mock.calls[0]).toEqual(['세션 갱신 실패', 'ResponseBodyError OAUTH_RESPONSE_BODY_ERROR']);
  });

  it('다른 리프레시 토큰은 따로 갱신한다', async () => {
    const refresher = vi.fn((token: string) => Promise.resolve({ ...fresh(3), refreshToken: `${token}-next` }));
    const [a, b] = await Promise.all([refreshSession(old('rt-a'), refresher), refreshSession(old('rt-b'), refresher)]);
    expect(refresher).toHaveBeenCalledTimes(2);
    expect(a?.refreshToken).toBe('rt-a-next');
    expect(b?.refreshToken).toBe('rt-b-next');
  });

  it('30초 안의 같은 토큰은 저장된 결과를 받는다', async () => {
    let n = 10;
    const refresher = vi.fn(() => Promise.resolve(fresh(n++)));
    expect(await refreshSession(old('rt-cache'), refresher)).toEqual(fresh(10));

    vi.advanceTimersByTime(29_999);
    expect(await refreshSession(old('rt-cache'), refresher)).toEqual(fresh(10));
    expect(refresher).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2);
    expect(await refreshSession(old('rt-cache'), refresher)).toEqual(fresh(11));
    expect(refresher).toHaveBeenCalledTimes(2);
  });
});
