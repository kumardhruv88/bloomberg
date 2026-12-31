import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAwake, onWaking } from './wake';

const BASE = 'https://api.example.com/v1';
const now = () => Promise.resolve();
const ok = () => new Response('{}', { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe('fetchAwake', () => {
  it('waits for a sleeping host with one shared poll, then retries', async () => {
    let up = false;
    let polls = 0;
    const f = vi.fn(async (url: string | URL) => {
      if (String(url).endsWith('/health')) {
        polls += 1;
        up = polls >= 3;
      }
      if (!up) throw new TypeError('Failed to fetch');
      return ok();
    });
    vi.stubGlobal('fetch', f);
    const seen: boolean[] = [];
    const off = onWaking((w) => seen.push(w));
    const [a, b] = await Promise.all([
      fetchAwake(BASE, `${BASE}/a`, {}, now),
      fetchAwake(BASE, `${BASE}/b`, {}, now),
    ]);
    off();
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(polls).toBe(3);
    expect(seen).toEqual([false, true, false]);
  });

  it("passes the API's own 503 through without waiting", async () => {
    const f = vi.fn(
      async () =>
        new Response('{}', {
          status: 503,
          headers: { 'content-type': 'application/problem+json' },
        }),
    );
    vi.stubGlobal('fetch', f);
    expect((await fetchAwake(BASE, `${BASE}/a`, {}, now)).status).toBe(503);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('fails straight away against a local API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('refused');
      }),
    );
    await expect(
      fetchAwake('http://localhost:8000/v1', 'http://localhost:8000/v1/a', {}, now),
    ).rejects.toThrow('refused');
  });
});
