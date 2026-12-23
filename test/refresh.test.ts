import assert from "node:assert/strict";
import { after, test } from "node:test";
import { normalizeConfig } from "../src/config.ts";
import { missedNote, nextState, readState } from "../src/core/refreshstate.ts";
import { Store } from "../src/db/store.ts";
import { REFRESH_STATE, refresh } from "../src/refresh.ts";
import { fetchJson, fetchText, NetworkError, setFetcher } from "../src/sources/http.ts";
import { PROFILE } from "./helpers.ts";

after(() => setFetcher(null));

/** A body that sends some text and then nothing more. */
const stalled = () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"jobs":')) }));
const slow = (parts: string[], ms: number) =>
  new Response(
    new ReadableStream({
      async start(c) {
        for (const p of parts) {
          await new Promise((r) => setTimeout(r, ms));
          c.enqueue(new TextEncoder().encode(p));
        }
        c.close();
      },
    }),
  );

test("a download that stalls is tried again, and a slow one that keeps arriving is left to finish", async () => {
  let calls = 0;
  setFetcher(async () => (++calls === 1 ? stalled() : Response.json({ ok: true })));
  assert.deepEqual(await fetchJson("https://example.com/a", { timeoutMs: 40 }), { ok: true });
  assert.equal(calls, 2);

  // Longer in all than one wait, with no gap as long as one.
  setFetcher(async () => slow(["a", "b", "c", "d", "é"], 60));
  assert.equal(await fetchText("https://example.com/b", { timeoutMs: 200, retries: 0 }), "abcdé");

  setFetcher(async () => stalled());
  await assert.rejects(fetchText("https://example.com/c", { timeoutMs: 20, retries: 0 }), (e: unknown) => e instanceof NetworkError && /example\.com: the download stalled/.test(e.message));
  setFetcher(() => new Promise(() => {}));
  await assert.rejects(fetchText("https://example.com/d", { timeoutMs: 20, retries: 0 }), /no reply in time/);
  await assert.rejects(fetchText("https://example.com/e", { timeoutMs: 5000, totalMs: 20 }), /took too long/);
});

const board = (id: number, title = "Machine Learning Engineer") => ({ id, title, absolute_url: `https://example.com/${id}`, location: { name: "Remote - US" }, content: "Python" });
const config = (tokens: string[]) => normalizeConfig({ boards: tokens.map((token) => ({ ats: "greenhouse", token })), fetch: { concurrency: 2, timeoutMs: 1000 } });
const tokenOf = (url: string) => /boards\/([^/]+)\//.exec(url)![1]!;

test("a board that has not changed is not sent again, and its jobs stay open", async () => {
  const st = new Store(":memory:");
  const sent: (string | null)[] = [];
  let jobs = [board(1), board(2, "Data Scientist")];
  let tag = '"v1"';
  setFetcher(async (_url, init) => {
    const asked = new Headers(init.headers).get("if-none-match");
    sent.push(asked);
    return asked === tag ? new Response(null, { status: 304 }) : Response.json({ jobs }, { headers: { etag: tag } });
  });
  const cfg = config(["globex"]);
  assert.equal((await refresh(st, cfg, PROFILE)).added, 2);
  const seen = st.listJobs()[0]!.lastSeen;
  await new Promise((r) => setTimeout(r, 5));
  const same = await refresh(st, cfg, PROFILE);
  assert.deepEqual([same.added, same.closed, same.failed, same.outcomes[0]!.stats!.seen], [0, 0, 0, 2]);
  assert.equal(st.listJobs().length, 2);
  assert.ok(st.listJobs()[0]!.lastSeen > seen);

  jobs = [board(1)];
  tag = '"v2"';
  assert.equal((await refresh(st, cfg, PROFILE)).closed, 1);
  await refresh(st, cfg, PROFILE, { force: true });
  assert.deepEqual(sent, [null, '"v1"', '"v1"', null], "a forced refresh reads the whole list");

  // A tag older than a day, or kept under another company name, is not used.
  st.setMeta("etag:greenhouse:globex", ['"v2"', new Date(Date.now() - 25 * 3_600_000).toISOString(), "1 "].join("\n"));
  await refresh(st, cfg, PROFILE);
  cfg.boards[0]!.company = "Globex Corporation";
  await refresh(st, cfg, PROFILE);
  assert.deepEqual(sent.slice(4), [null, null]);
  st.close();
});

test("sources the connection failed get a second turn, and the rest is said plainly", async () => {
  const st = new Store(":memory:");
  const calls = new Map<string, number>();
  let down = new Set(["initech"]);
  setFetcher(async (url) => {
    const t = tokenOf(url);
    calls.set(t, (calls.get(t) ?? 0) + 1);
    // Three tries make one turn.
    if (down.has(t) || (t === "acme" && calls.get(t)! <= 3)) throw new Error("socket hang up");
    if (t === "gone") return new Response("no", { status: 404 });
    return Response.json({ jobs: [board(t.length, `${t} engineer`)] });
  });
  const r = await refresh(st, config(["globex", "acme", "initech", "gone"]), PROFILE);
  assert.deepEqual([r.failed, r.network, r.added], [2, 1, 2]);
  assert.deepEqual([calls.get("acme"), calls.get("initech"), calls.get("gone")], [4, 6, 1]);
  assert.equal(st.lastRun("greenhouse:acme")!.ok, true);
  assert.equal(st.runStreak("greenhouse:initech").failures, 1, "both turns are one run in the log");
  const state = readState(st.meta(REFRESH_STATE))!;
  assert.deepEqual([state.sources, state.failed, state.network, state.fullAt], [4, 2, 1, null]);

  // Nobody answered: the connection is down, so there is no second turn.
  calls.clear();
  down = new Set(["globex", "initech"]);
  assert.equal((await refresh(st, config(["globex", "initech"]), PROFILE)).failed, 2);
  assert.deepEqual([...calls.values()], [3, 3]);
  assert.match(missedNote(readState(st.meta(REFRESH_STATE)))!, /^The internet connection was slow or down at the last check, so 2 of 2 job sources did not answer\./);
  st.close();
});

test("a refresh on a slow connection stops asking, and the next one starts with those it missed", async () => {
  const st = new Store(":memory:");
  let asked: string[] = [];
  setFetcher(async (url) => {
    asked.push(tokenOf(url));
    await new Promise((r) => setTimeout(r, 30));
    return Response.json({ jobs: [] });
  });
  const cfg = config(["globex", "acme", "initech", "hooli"]);
  const cut = await refresh(st, cfg, PROFILE, { maxMs: 10 });
  assert.deepEqual([asked, cut.failed, cut.network], [["globex", "acme"], 2, 2]);
  assert.equal(st.lastRun("greenhouse:hooli"), undefined, "a source nobody asked is not a failing board");
  asked = [];
  await refresh(st, cfg, PROFILE);
  assert.deepEqual(asked.slice(0, 2).sort(), ["hooli", "initech"]);
  st.close();
});

test("the note needs many missed sources, and the last complete check is kept", () => {
  const at = "2026-06-15T12:00:00.000Z";
  const full = nextState(undefined, { at, sources: 70, failed: 0, network: 0 });
  assert.equal(full.fullAt, at);
  const next = nextState(full, { at: "2026-06-15T13:00:00.000Z", sources: 70, failed: 3, network: 3 });
  assert.equal(next.fullAt, at);
  assert.equal(missedNote(next), undefined);
  assert.match(missedNote({ ...next, failed: 30, network: 2 })!, /^At the last check, 30 of 70/);
  assert.equal(missedNote(undefined), undefined);
  assert.equal(readState("not json"), undefined);
});
