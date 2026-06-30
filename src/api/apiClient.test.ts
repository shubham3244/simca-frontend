import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// apiClient captures env.API_BASE_URL at module load — mock it to '' so the
// fetched URL equals the endpoint path, which keeps the assertions readable.
vi.mock('../config/env', () => ({ env: { API_BASE_URL: '' } }));

/** Minimal Response stand-in for the fetch mock. */
function res(status: number, body: unknown = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('apiClient — silent token refresh on 401', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Fresh module each test so the module-level single-flight refreshPromise
    // never leaks state between cases.
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function loadClient() {
    return (await import('./apiClient')).apiClient;
  }

  it('on 401, refreshes once and replays the original request', async () => {
    const calls: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      calls.push(url);
      if (url.endsWith('/auth/refresh')) return Promise.resolve(res(200));
      const hits = calls.filter((c) => c.endsWith('/claims')).length;
      return Promise.resolve(hits === 1 ? res(401, { message: 'expired' }) : res(200, { ok: true }));
    });

    const apiClient = await loadClient();
    await expect(apiClient.get('/claims')).resolves.toEqual({ ok: true });
    expect(calls).toEqual(['/claims', '/auth/refresh', '/claims']);
  });

  it('refreshes on a /auth/me 401 (the bug Akash flagged)', async () => {
    const calls: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      calls.push(url);
      if (url.endsWith('/auth/refresh')) return Promise.resolve(res(200));
      const hits = calls.filter((c) => c.endsWith('/auth/me')).length;
      return Promise.resolve(hits === 1 ? res(401) : res(200, { user: { id: '1' } }));
    });

    const apiClient = await loadClient();
    await expect(apiClient.get('/auth/me')).resolves.toEqual({ user: { id: '1' } });
    expect(calls).toEqual(['/auth/me', '/auth/refresh', '/auth/me']);
  });

  it('dedupes concurrent 401s into a single refresh', async () => {
    let refreshCount = 0;
    const hits: Record<string, number> = {};
    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        return Promise.resolve(res(200));
      }
      hits[url] = (hits[url] ?? 0) + 1;
      return Promise.resolve(hits[url] === 1 ? res(401) : res(200, { url }));
    });

    const apiClient = await loadClient();
    const [a, b, c] = await Promise.all([
      apiClient.get('/a'),
      apiClient.get('/b'),
      apiClient.get('/c'),
    ]);

    expect(refreshCount).toBe(1); // single-flight across the burst
    expect([a, b, c]).toEqual([{ url: '/a' }, { url: '/b' }, { url: '/c' }]);
  });

  it('throws the original 401 (no replay) when the refresh fails', async () => {
    const calls: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      calls.push(url);
      if (url.endsWith('/auth/refresh')) return Promise.resolve(res(401, { message: 'no refresh token' }));
      return Promise.resolve(res(401, { statusCode: 401, message: 'expired' }));
    });

    const apiClient = await loadClient();
    await expect(apiClient.get('/claims')).rejects.toMatchObject({ statusCode: 401 });
    expect(calls).toEqual(['/claims', '/auth/refresh']); // attempted refresh, did NOT replay
  });

  it('does not attempt a refresh on a NO_REFRESH endpoint (/auth/login)', async () => {
    const calls: string[] = [];
    fetchMock.mockImplementation((url: string) => {
      calls.push(url);
      return Promise.resolve(res(401, { statusCode: 401, message: 'bad credentials' }));
    });

    const apiClient = await loadClient();
    await expect(
      apiClient.post('/auth/login', { email: 'x', password: 'y' }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(calls).toEqual(['/auth/login']); // never hit /auth/refresh
  });
});
