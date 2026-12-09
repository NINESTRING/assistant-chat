import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./env', () => ({ env: { API_URL: 'http://api.test' } }));
vi.mock('./session', () => ({ requireAccessToken: vi.fn(async () => 'secret-token') }));

import { apiFetch, apiGet } from './api';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe('apiGet', () => {
  it('토큰을 Authorization에 붙이고 no-store로 부른다', async () => {
    fetchMock.mockResolvedValue(json(200, { total: 1 }));
    const result = await apiGet<{ total: number }>('/spending/summary', { month: '2026-11' });
    expect(result).toEqual({ ok: true, data: { total: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://api.test/spending/summary?month=2026-11');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer secret-token');
  });

  it('빈 파라미터는 보내지 않는다', async () => {
    fetchMock.mockResolvedValue(json(200, []));
    await apiGet('/diary', { keywords: '', limit: undefined, from: '2026-11-01', page: 0 });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.has('keywords')).toBe(false);
    expect(url.searchParams.has('limit')).toBe(false);
    expect(url.searchParams.get('from')).toBe('2026-11-01');
    expect(url.searchParams.get('page')).toBe('0');
  });

  it('연결 실패는 unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await apiGet('/x')).toEqual({ ok: false, kind: 'unreachable' });
  });

  it('503은 unreachable', async () => {
    fetchMock.mockResolvedValue(json(503));
    expect(await apiGet('/x')).toEqual({ ok: false, kind: 'unreachable' });
  });

  it('400은 error', async () => {
    fetchMock.mockResolvedValue(json(400, { message: ['month: bad'] }));
    expect(await apiGet('/x')).toEqual({ ok: false, kind: 'error' });
  });

  it('401은 /login으로 redirect', async () => {
    fetchMock.mockResolvedValue(json(401));
    await expect(apiGet('/x')).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;.*\/login;/) });
  });

  it('2xx인데 JSON이 아니면 unreachable', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await apiGet('/x')).toEqual({ ok: false, kind: 'unreachable' });
  });
});

describe('apiFetch', () => {
  it('응답을 그대로 돌려주고 토큰을 붙인다', async () => {
    const response = json(200, { ok: 1 });
    fetchMock.mockResolvedValue(response);
    const result = await apiFetch('/conversations', { method: 'DELETE', accessToken: 't0k' });
    expect(result).toBe(response);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://api.test/conversations');
    expect(init.method).toBe('DELETE');
    expect(init.cache).toBe('no-store');
    expect(init).not.toHaveProperty('accessToken');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer t0k');
  });
});
