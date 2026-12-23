// Small HTTP client for public job APIs: timeouts, bounded retries, Retry-After, polite user agent.
// A slow download may finish as long as it keeps arriving; one that stalls is tried again.

export interface HttpOptions {
  /** The longest wait for the reply, or for its next part. */
  timeoutMs?: number;
  /** The longest one address may take with its retries; by default two minutes, or three waits if longer. */
  totalMs?: number;
  retries?: number;
  userAgent?: string;
  method?: "GET" | "POST";
  body?: unknown;
}

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;
  /** How long the server said to wait before asking again, when it said so. */
  readonly retryAfterMs: number | undefined;
  constructor(status: number, url: string, message: string, retryAfterMs?: number) {
    super(message);
    this.status = status;
    this.url = url;
    this.retryAfterMs = retryAfterMs;
  }
}

/** No usable reply came: the connection failed, stalled or ran out of time. */
export class NetworkError extends HttpError {
  constructor(url: string, why: string) {
    super(0, url, `Network error for ${new URL(url).host}: ${why}`);
  }
}

export const DEFAULT_USER_AGENT = "job-autopilot/0.1 (personal job search; respects robots and rate limits)";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Test seam: replace to serve fixtures instead of the network. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetcher = (url, init) => fetch(url, init);
export function setFetcher(f: Fetcher | null): void {
  fetcher = f ?? ((url, init) => fetch(url, init));
}

export async function fetchJson<T = unknown>(url: string, opts: HttpOptions = {}): Promise<T> {
  const text = await fetchText(url, { ...opts });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(0, url, `Invalid JSON from ${new URL(url).host}`);
  }
}

export async function fetchText(url: string, opts: HttpOptions = {}): Promise<string> {
  return new TextDecoder().decode((await fetchOk(url, opts)).body);
}

/** The text and its version tag, or undefined text when the server says it still is the version in `etag`. */
export async function fetchTextIfChanged(url: string, opts: HttpOptions, etag?: string): Promise<{ text: string | undefined; etag: string | undefined }> {
  const r = await fetchOk(url, opts, etag);
  return { text: r.status === 304 ? undefined : new TextDecoder().decode(r.body), etag: r.etag };
}

/** For a file that is not text, such as a workbook. */
export async function fetchBytes(url: string, opts: HttpOptions = {}): Promise<Uint8Array> {
  return (await fetchOk(url, opts)).body;
}

interface Reply {
  status: number;
  headers: Headers;
  body: Uint8Array;
  etag: string | undefined;
}

/** One request, read to its end, given up when nothing arrives for `waitMs` or at `deadline`. */
async function once(url: string, init: RequestInit, waitMs: number, deadline: number): Promise<Reply> {
  const control = new AbortController();
  let stop!: (why: Error) => void;
  const stopped = new Promise<never>((_, reject) => (stop = reject));
  stopped.catch(() => {});
  const giveUp = (why: string) => {
    stop(new Error(why));
    control.abort();
  };
  const last = setTimeout(() => giveUp("the download took too long"), Math.max(0, deadline - Date.now()));
  let timer = setTimeout(() => giveUp("no reply in time"), waitMs);
  try {
    const res = await Promise.race([fetcher(url, { ...init, signal: control.signal }), stopped]);
    const parts: Uint8Array[] = [];
    const reader = res.body?.getReader();
    while (reader) {
      clearTimeout(timer);
      timer = setTimeout(() => giveUp("the download stalled"), waitMs);
      const { done, value } = await Promise.race([reader.read(), stopped]);
      if (done) break;
      parts.push(value);
    }
    return { status: res.status, headers: res.headers, body: new Uint8Array(Buffer.concat(parts)), etag: res.headers.get("etag") ?? undefined };
  } finally {
    clearTimeout(timer);
    clearTimeout(last);
  }
}

/** A Retry-After header, given in seconds or as a date. */
function retryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return ms > 0 ? ms : undefined;
}

/** The longest pause worth sitting out; a longer one is reported instead of being cut short. */
const LONGEST_WAIT_MS = 30_000;

async function fetchOk(url: string, opts: HttpOptions, etag?: string): Promise<Reply> {
  const retries = opts.retries ?? 2;
  const waitMs = opts.timeoutMs ?? 20_000;
  const deadline = Date.now() + (opts.totalMs ?? Math.max(120_000, 3 * waitMs));
  let attempt = 0;
  for (;;) {
    let res: Reply;
    try {
      res = await once(url, {
        method: opts.method ?? "GET",
        headers: {
          "user-agent": opts.userAgent ?? DEFAULT_USER_AGENT,
          accept: "application/json, text/plain, */*",
          ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
          ...(etag ? { "if-none-match": etag } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : null,
        redirect: "follow",
      }, waitMs, deadline);
    } catch (err) {
      if (attempt++ < retries && Date.now() + 500 * 2 ** attempt < deadline) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw new NetworkError(url, (err as Error).message);
    }
    if ((res.status >= 200 && res.status < 300) || (etag && res.status === 304)) return res;
    const retryable = res.status === 429 || res.status >= 500;
    const asked = retryable ? retryAfter(res.headers.get("retry-after")) : undefined;
    if (retryable && (asked ?? 0) <= LONGEST_WAIT_MS && attempt++ < retries) {
      await sleep(asked ?? 800 * 2 ** attempt);
      continue;
    }
    throw new HttpError(res.status, url, `HTTP ${res.status} from ${new URL(url).host}`, asked);
  }
}

/** Runs tasks with at most `limit` in flight, preserving input order in the results. */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
