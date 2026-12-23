// Synthetic test data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { normalizeConfig } from "../src/config.ts";
import { Store } from "../src/db/store.ts";
import { openCommand, whatRuns } from "../src/open.ts";
import { createApp } from "../src/web/server.ts";
import { PROFILE } from "./helpers.ts";

const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}/`)));

test("a second start tells this app from another program and from a free port", async () => {
  const store = new Store(":memory:");
  const app = createApp({ store, config: normalizeConfig({}), profile: PROFILE, resume: "", persist: false });
  const other = createServer((_req, res) => res.end("<title>Something else</title>"));
  const [mine, theirs] = [await listen(app.server), await listen(other)];
  assert.equal(await whatRuns(mine), "app");
  assert.equal(await whatRuns(theirs), "other");
  for (const s of [app.server, other]) {
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
  }
  assert.equal(await whatRuns(theirs), "nothing");
  store.close();
});

test("the address is handed to the system without a shell", () => {
  const url = "http://127.0.0.1:4517/today";
  assert.deepEqual(openCommand(url, "win32"), { command: "rundll32", args: ["url.dll,FileProtocolHandler", url] });
  assert.deepEqual(openCommand(url, "darwin"), { command: "open", args: [url] });
  assert.deepEqual(openCommand(url, "linux"), { command: "xdg-open", args: [url] });
});
