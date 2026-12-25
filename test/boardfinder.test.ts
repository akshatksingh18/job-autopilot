import { test } from "node:test";
import assert from "node:assert/strict";
import { boardProof, boardTokens } from "../src/core/boardmatch.ts";
import { boardFit, boardName, boardsWanted, FIND_KINDS, findBoards, followFind, lookUpCompany, openFinds, unfollowedFilers, withClues } from "../src/boardfinder.ts";
import { normalizeConfig } from "../src/config.ts";
import type { WatchSuggestion } from "../src/core/watch.ts";
import { aliasFor, Store } from "../src/db/store.ts";
import { discoverBoards, refusedText } from "../src/sources/ats.ts";
import { employerKeys } from "../src/sources/h1b.ts";
import { setFetcher } from "../src/sources/http.ts";
import { LcaAggregate } from "../src/sources/lca.ts";
import { PROFILE, raw } from "./helpers.ts";

const job = (over: Partial<Parameters<typeof raw>[0]> = {}) => raw({ source: "ashby", company: "Globex", title: "Data Scientist", locationText: "Austin, TX", descriptionText: "Join us.", ...over });

test("a board needs more than a part of the name to be the employer's", () => {
  const who = { key: "globex robotics", states: ["TX"], titles: [] };
  assert.deepEqual(boardTokens("globex robotics"), ["globexrobotics", "globex-robotics", "globex"]);
  assert.equal(boardProof(who, "globex-robotics", [job()]), "token");
  assert.equal(boardProof(who, "globex", [job()]), undefined, "Globex alone may be another company, even in the same state");
  assert.equal(boardProof(who, "globex", [job({ descriptionText: "At Globex Robotics, we build arms." })]), "text");
  assert.equal(boardProof(who, "globex", [job({ company: "Globex Robotics, Inc." })]), "company");
  assert.equal(boardProof({ ...who, titles: ["Data Scientist"] }, "globex", [job()]), "title");
  // A one-word name can be anybody's, so its address proves nothing by itself.
  const one = { key: "initech", states: ["TX"], titles: [] };
  assert.equal(boardProof(one, "initech", [job()]), "place");
  assert.equal(boardProof(one, "initech", [job({ locationText: "Paris, France" })]), "name");
});

const suggestion = (company: string, over: Partial<WatchSuggestion> = {}): WatchSuggestion => ({ key: company.toLowerCase(), company, applied: 0, saved: 0, contacts: 0, feedBest: null, ...over });

function filings(): Store {
  const store = new Store(":memory:");
  const agg = new LcaAggregate();
  const add = (employer: string, times: number, placed = false) => {
    for (let i = 0; i < times; i++)
      agg.add({ employer, keys: employerKeys(employer), title: "Data Scientist", soc: "15-2051", city: "", state: "TX", wage: 150000, pw: null, level: "", visa: "H-1B", year: 2026, hire: true, placed });
  };
  add("Globex Robotics Inc", 5);
  add("Initech LLC", 4);
  add("Umbrella Labs Inc", 3);
  add("Bodyshop Staffing Inc", 9, true);
  store.importLca(agg);
  return store;
}

const ashby = (jobs: { id: string; title: string; text: string }[]) =>
  Response.json({ jobs: jobs.map((j) => ({ id: j.id, title: j.title, location: "Austin, TX", descriptionPlain: j.text, jobUrl: `https://jobs.ashbyhq.com/x/${j.id}`, isListed: true })) });

test("many employers are looked up at once, politely, and followed by the user's choice", async () => {
  const store = filings();
  const config = normalizeConfig({ boards: [], feeds: {} });
  const filers = unfollowedFilers(store, config, PROFILE, []);
  const wanted = boardsWanted(store, config, [suggestion("Hooli", { feedBest: 80 }), suggestion("Vandelay", { contacts: 2 })], filers);
  assert.deepEqual(wanted.map((w) => w.key), ["hooli", "globex robotics", "initech", "umbrella labs"], "suggestions first; no staffing firms, nobody known only as a contact's employer");

  const asked: string[] = [];
  setFetcher(async (url) => {
    asked.push(url);
    if (url.includes("/job-board/globex?")) return ashby([{ id: "1", title: "Data Scientist", text: "Globex Robotics needs Python and SQL." }, { id: "2", title: "Forklift Driver", text: "Globex Robotics." }]);
    if (url.includes("lever.co")) return new Response("slow down", { status: 429 });
    return new Response("no", { status: 404 });
  });
  try {
    const run = await findBoards(store, config, PROFILE, withClues(store, config, wanted));
    assert.equal(run.found, 1);
    assert.deepEqual(run.refused, ["lever"]);
    assert.ok(asked.filter((u) => u.includes("lever.co")).length <= 6, "a service that asks for a pause is left alone");
    assert.ok(!FIND_KINDS.includes("workable") && !asked.some((u) => u.includes("workable")));
    assert.equal(boardName({ name: "Quillwork AI, Inc.", hires: 3 }, "ashby", "Quillwork"), "Quillwork AI");
    assert.equal(boardName({ name: "BRAMBLE INC.", hires: 3 }, "ashby", "Bramble"), "Bramble");
    assert.equal(boardName({ name: "QRS Labs", hires: 0 }, "ashby", "Qrs Labs"), "QRS Labs");
  } finally {
    setFetcher(null);
  }
  const [found, ...rest] = openFinds(store.boardFinds(), config);
  assert.equal(rest.length, 0);
  assert.equal(found!.name, "Globex Robotics Inc");
  assert.deepEqual([found!.board.ats, found!.board.token, found!.board.jobs, found!.board.fits, found!.board.bestTitle, found!.board.proof], ["ashby", "globex", 2, 1, "Data Scientist", "text"]);

  followFind(store, config, found!);
  followFind(store, config, found!);
  assert.deepEqual(config.boards, [{ ats: "ashby", token: "globex", company: "Globex Robotics" }]);
  assert.deepEqual(config.employerAliases, {});
  // A board that calls itself something shorter would show no visa record, so the two are tied.
  followFind(store, config, { ...found!, board: { ...found!.board, token: "globex2", company: "Globex" } });
  assert.deepEqual(config.employerAliases, { Globex: "Globex Robotics Inc" });
  assert.equal(aliasFor("globex", config.employerAliases), "Globex Robotics Inc");
  assert.equal(aliasFor("constructor", config.employerAliases), undefined);
  assert.equal(store.filingHistory("Globex", config.employerAliases)?.name, "Globex Robotics Inc");
  assert.deepEqual(openFinds(store.boardFinds(), config), []);
  store.close();
});

test("an employer looked up lately is not asked about again, nor one the user turned down", () => {
  const store = filings();
  const config = normalizeConfig({ boards: [], feeds: {} });
  const filers = unfollowedFilers(store, config, PROFILE, []);
  const board = { ats: "ashby", token: "initech", company: "Initech", jobs: 3, fits: 1, bestTitle: "Data Scientist", bestScore: 60, proof: "name" } as const;
  store.saveBoardFind({ key: "globex robotics", name: "Globex Robotics Inc", hires: 5, board: null });
  store.saveBoardFind({ key: "initech", name: "Initech LLC", hires: 4, board });
  assert.deepEqual(boardsWanted(store, config, [], filers).map((w) => w.key), ["umbrella labs"]);
  store.refuseBoardFind("initech");
  assert.deepEqual(openFinds(store.boardFinds(), config), []);
  const later = Date.now() + 90 * 86_400_000;
  assert.deepEqual(boardsWanted(store, config, [], filers, later).map((w) => w.key), ["globex robotics", "umbrella labs"]);
  store.close();
});

test("a job that rules the user out is no reason to follow a board", () => {
  const store = filings();
  const config = normalizeConfig({ boards: [], feeds: {} });
  const fit = boardFit(store, config, { ...PROFILE, needsSponsorship: true }, "Globex Robotics Inc", [
    job({ descriptionText: "Python, SQL. We are unable to sponsor visas now or in the future." }),
  ]);
  assert.deepEqual(fit, { fits: 0, bestTitle: "", bestScore: 0 });
  store.close();
});

test("a service that asks for a pause is named rather than counted as no board", async () => {
  setFetcher(async (url) => new Response("", { status: url.includes("workable") ? 429 : 404 }));
  try {
    const r = await discoverBoards("Globex");
    assert.deepEqual(r, { boards: [], refused: ["workable"] });
    assert.match(refusedText(r.refused), /^Workable asked for a pause, so its boards were not all checked/);
    assert.equal(refusedText([]), "");

    // The refusal is remembered: the next search does not ask it, and still names it.
    const store = new Store(":memory:");
    await lookUpCompany(store, "Globex");
    const asked: string[] = [];
    setFetcher(async (url) => (asked.push(url), new Response("", { status: 404 })));
    assert.deepEqual((await lookUpCompany(store, "Initech")).refused, ["workable"]);
    assert.ok(asked.length && !asked.some((u) => u.includes("workable")));
    store.close();
  } finally {
    setFetcher(null);
  }
});
