// Passes the pages under /people/ through to the people folder's own local server. This app keeps none of what
// passes, never logs it, and lets only its own pages ask for it.

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { request, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import { join } from "node:path";

/** Where the pages are mounted, and the only paths this file answers for. */
export const PEOPLE_PATH = "/people/";
export const PEOPLE_BODY_LIMIT = 12 * 1024 * 1024;

/** Drafting with Claude can take minutes. */
const TIMEOUT_MS = 9 * 60_000;
const START_WAIT_MS = 10_000;
const RETRY_MS = 250;
const READ_LIMIT = 1_000_000;

export interface PeopleRequest {
  method: "GET" | "POST";
  /** The path after /people/, with its query. */
  rest: string;
  body?: string | undefined;
}

export interface PeopleOptions {
  /** Starts the folder's server (tests). */
  start?: ((folder: string) => void) | undefined;
  startWaitMs?: number | undefined;
}

class NotRunning extends Error {}

/** Starts the folder's server hidden, and lets it outlive this app: it stops itself when idle. */
function startServer(folder: string): void {
  const child = spawn(process.platform === "win32" ? "pythonw" : "python3", ["-I", "bridge.py"], { cwd: folder, detached: true, stdio: "ignore", windowsHide: true });
  child.on("error", () => {});
  child.unref();
}

/**
 * Why a request for the people pages must be refused, or undefined when it is one of this app's own.
 * Other websites open in the same browser can reach this address, so nothing is answered on trust.
 */
export function refusal(method: string, pathname: string, headers: IncomingHttpHeaders, port: number): string | undefined {
  const site = headers["sec-fetch-site"];
  const opening = method === "GET" && pathname === PEOPLE_PATH && headers["sec-fetch-mode"] === "navigate" && headers["sec-fetch-dest"] === "document";
  if (site !== undefined && site !== "same-origin" && !opening) return "Only this app's own pages can open this.";
  const own = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  if (headers.origin !== undefined && !own.includes(headers.origin)) return "Only this app's own pages can open this.";
  if (method === "GET") return undefined;
  if (method !== "POST") return "This can't be done here.";
  if (headers.origin === undefined) return "The request doesn't say which page sent it.";
  if (!/^application\/json\b/i.test(headers["content-type"] ?? "")) return "Only JSON is accepted here.";
  // Another site can't add this header without asking first, and nothing here says yes.
  if (headers["x-people"] !== "1") return "The request isn't from the people pages.";
  return undefined;
}

export class PeoplePages {
  private readonly folder: string;
  private readonly opts: PeopleOptions;
  private starting: Promise<void> | undefined;

  constructor(folder: string, opts: PeopleOptions = {}) {
    this.folder = folder;
    this.opts = opts;
  }

  /** The port and key the folder's server wrote for itself. Read each time, since a restart may change them. */
  private door(): { port: number; key: string } | undefined {
    try {
      const text = readFileSync(join(this.folder, "generated", "bridge.js"), "utf8");
      const port = Number(/"port":\s*(\d{1,5})\b/.exec(text)?.[1]);
      const key = /"key":\s*"([\w-]{30,})"/.exec(text)?.[1];
      return key && port > 0 && port < 65_536 ? { port, key } : undefined;
    } catch {
      return undefined;
    }
  }

  private send(q: PeopleRequest, res: ServerResponse, headers: Record<string, string>, appUrl: string, dress?: (page: string) => string): Promise<void> {
    const door = this.door();
    if (!door) return Promise.reject(new NotRunning());
    return new Promise((resolve, reject) => {
      let connected = false;
      const body = q.body === undefined ? undefined : Buffer.from(q.body, "utf8");
      const out = request(
        {
          host: "127.0.0.1",
          port: door.port,
          method: q.method,
          path: `/app/${q.rest}`,
          agent: false,
          timeout: TIMEOUT_MS,
          // Built from nothing: the browser's cookies, origin and other headers stay here.
          headers: { host: `127.0.0.1:${door.port}`, "x-key": door.key, "x-app-url": appUrl, ...(body ? { "content-type": "application/json", "content-length": String(body.length) } : {}) },
        },
        (answer) => {
          const type = answer.headers["content-type"] ?? "application/json; charset=utf-8";
          res.writeHead(answer.statusCode ?? 502, { ...headers, "content-type": type });
          answer.on("error", () => (res.destroy(), resolve()));
          if (dress && answer.statusCode === 200 && /^text\/html\b/.test(type)) {
            const parts: Buffer[] = [];
            answer.on("data", (part: Buffer) => parts.push(part));
            answer.on("end", () => (res.end(dress(Buffer.concat(parts).toString("utf8"))), resolve()));
            return;
          }
          answer.on("end", resolve);
          answer.pipe(res);
        },
      );
      out.on("socket", (s) => s.once("connect", () => (connected = true)));
      out.on("timeout", () => out.destroy(new Error("timed out")));
      // Sent again only when nothing was listening, so a change can never be saved twice.
      out.on("error", (err) => (res.headersSent ? (res.destroy(), resolve()) : reject(connected ? err : new NotRunning())));
      out.end(body);
    });
  }

  private start(): Promise<void> {
    this.starting ??= (async () => {
      (this.opts.start ?? startServer)(this.folder);
      const until = Date.now() + (this.opts.startWaitMs ?? START_WAIT_MS);
      while (Date.now() < until && !(await this.listening())) await new Promise((r) => setTimeout(r, RETRY_MS));
    })().finally(() => (this.starting = undefined));
    return this.starting;
  }

  private listening(): Promise<boolean> {
    const door = this.door();
    if (!door) return Promise.resolve(false);
    return new Promise((resolve) => {
      const probe = request({ host: "127.0.0.1", port: door.port, path: "/", agent: false, timeout: 1000 }, (r) => (r.resume(), resolve(true)));
      probe.on("timeout", () => probe.destroy());
      probe.on("error", () => resolve(false));
      probe.end();
    });
  }

  /** Reads one JSON answer for this app's own use, starting the server if needed; undefined when it has none. */
  async read(rest: string, timeoutMs = 5000): Promise<unknown> {
    if (!existsSync(join(this.folder, "bridge.py"))) return undefined;
    if (!(await this.listening())) await this.start();
    const door = this.door();
    if (!door) return undefined;
    return new Promise((resolve) => {
      const out = request({ host: "127.0.0.1", port: door.port, path: `/app/${rest}`, agent: false, timeout: timeoutMs, headers: { host: `127.0.0.1:${door.port}`, "x-key": door.key } }, (answer) => {
        let text = "";
        answer.setEncoding("utf8");
        answer.on("data", (c: string) => {
          text += c;
          if (text.length > READ_LIMIT) out.destroy();
        });
        answer.on("error", () => resolve(undefined));
        answer.on("close", () => {
          try {
            resolve(answer.statusCode === 200 ? JSON.parse(text) : undefined);
          } catch {
            resolve(undefined);
          }
        });
      });
      out.on("timeout", () => out.destroy());
      out.on("error", () => resolve(undefined));
      out.end();
    });
  }

  /** Answers into `res`, or returns false when the folder's server can't be reached. `dress` may change a page on its way. */
  async pass(q: PeopleRequest, res: ServerResponse, headers: Record<string, string>, appUrl: string, dress?: (page: string) => string): Promise<boolean> {
    try {
      await this.send(q, res, headers, appUrl, dress);
      return true;
    } catch (err) {
      if (!(err instanceof NotRunning) || !existsSync(join(this.folder, "bridge.py"))) return false;
    }
    await this.start();
    return this.send(q, res, headers, appUrl, dress).then(
      () => true,
      () => false,
    );
  }
}
