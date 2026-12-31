/**
 * The free API host sleeps when idle and takes up to a minute to boot. Until then its proxy
 * answers without CORS headers, so the browser reports a "CORS" or network error. Instead of
 * failing, requests wait here for one shared health poll, then go out again.
 */

type Listener = (waking: boolean) => void;

const POLL_MS = 3_000;
const MAX_WAIT_MS = 100_000;

const listeners = new Set<Listener>();
let wake: Promise<boolean> | null = null;

export function onWaking(fn: Listener): () => void {
  listeners.add(fn);
  fn(wake !== null);
  return () => void listeners.delete(fn);
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A gateway error from the host's proxy; the API's own errors are always problem+json. */
export function isHostAsleep(res: Pick<Response, 'status' | 'headers'>): boolean {
  return (
    [502, 503, 504].includes(res.status) &&
    !(res.headers.get('content-type') ?? '').includes('json')
  );
}

async function poll(base: string, wait: (ms: number) => Promise<void>): Promise<boolean> {
  for (let waited = 0; waited < MAX_WAIT_MS; waited += POLL_MS) {
    try {
      if ((await fetch(`${base}/health`, { cache: 'no-store' })).ok) return true;
    } catch {
      /* still booting */
    }
    await wait(POLL_MS);
  }
  return false;
}

/** Resolves true once the API answers. Concurrent callers share one poll. */
export function waitForApi(base: string, wait = sleep): Promise<boolean> {
  if (!wake) {
    wake = poll(base, wait).finally(() => {
      wake = null;
      listeners.forEach((fn) => fn(false));
    });
    listeners.forEach((fn) => fn(true));
  }
  return wake;
}

/** fetch() that waits for a sleeping API once, then retries. Local APIs fail straight away. */
export async function fetchAwake(
  base: string,
  url: URL | string,
  init: RequestInit = {},
  wait = sleep,
): Promise<Response> {
  const local = /\/\/(localhost|127\.0\.0\.1)/.test(base);
  let failure: unknown;
  try {
    const res = await fetch(url, init);
    if (local || !isHostAsleep(res)) return res;
  } catch (err) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (local || offline || init.signal?.aborted) throw err;
    failure = err;
  }
  if (!(await waitForApi(base, wait)) && failure) throw failure;
  init.signal?.throwIfAborted();
  return fetch(url, init);
}
