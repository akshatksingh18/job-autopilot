// Fetches the fill pack from the local app. Only this worker talks to the app, and only to the
// loopback address saved in the options.
"use strict";

const DEFAULT_APP = "http://127.0.0.1:4517";

function appOrigin(raw) {
  try {
    const u = new URL(raw || DEFAULT_APP);
    if (u.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(u.hostname)) return undefined;
    return u.origin;
  } catch {
    return undefined;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg || !["jap-fill", "jap-log"].includes(msg.type) || typeof msg.url !== "string") return false;
  (async () => {
    const { appUrl, token } = await chrome.storage.local.get(["appUrl", "token"]);
    const origin = appOrigin(appUrl);
    if (!origin) return reply({ error: "Set the app address (http://127.0.0.1:<port>) in the extension's options." });
    if (!token) return reply({ error: "Enter the pairing token from the app's Settings, Resume and answers, in the extension's options." });
    if (msg.type === "jap-log") {
      try {
        const res = await fetch(`${origin}/api/fill/log`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ url: msg.url, filled: Number(msg.filled) || 0, questions: Array.isArray(msg.questions) ? msg.questions : [] }),
          credentials: "omit",
          cache: "no-store",
        });
        return reply(res.ok ? await res.json() : { recorded: false });
      } catch {
        return reply({ recorded: false });
      }
    }
    try {
      const res = await fetch(`${origin}/api/fill?url=${encodeURIComponent(msg.url)}`, {
        headers: { authorization: `Bearer ${token}` },
        credentials: "omit",
        cache: "no-store",
      });
      const body = await res.json().catch(() => ({}));
      reply(res.ok ? { pack: body } : { error: body.error || `The app answered ${res.status}.` });
    } catch {
      reply({ error: "Could not reach Job Autopilot. Start it with `npm run serve` and check the address in the options." });
    }
  })();
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.runtime.openOptionsPage();
});
