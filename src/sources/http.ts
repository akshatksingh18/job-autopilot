// Small HTTP client for public job APIs: timeout, bounded retries, Retry-After, polite user agent.

export interface HttpOptions {
  timeoutMs?: number;
  retries?: number;
  userAgent?: string;
  method?: "GET" | "POST";
  body?: unknown;
}

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;
  constructor(status: number, url: string, message: string) {
    super(message);
    this.status = status;
    this.url = url;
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
  return (await fetchOk(url, opts)).text();
}

/** For a file that is not text, such as a workbook. */
export async function fetchBytes(url: string, opts: HttpOptions = {}): Promise<Uint8Array> {
  return new Uint8Array(await (await fetchOk(url, opts)).arrayBuffer());
}

async function fetchOk(url: string, opts: HttpOptions): Promise<Response> {
  const retries = opts.retries ?? 2;
  let attempt = 0;
  for (;;) {
    let res: Response;
    try {
      res = await fetcher(url, {
        method: opts.method ?? "GET",
        headers: {
          "user-agent": opts.userAgent ?? DEFAULT_USER_AGENT,
          accept: "application/json, text/plain, */*",
          ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : null,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
        redirect: "follow",
      });
    } catch (err) {
      if (attempt++ < retries) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw new HttpError(0, url, `Network error for ${new URL(url).host}: ${(err as Error).message}`);
    }
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt++ < retries) {
      const after = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 30) * 1000 : 800 * 2 ** attempt);
      continue;
    }
    throw new HttpError(res.status, url, `HTTP ${res.status} from ${new URL(url).host}`);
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
