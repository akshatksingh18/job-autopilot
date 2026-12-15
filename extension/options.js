"use strict";

const $ = (id) => document.getElementById(id);

chrome.storage.local.get(["appUrl", "token"]).then(({ appUrl, token }) => {
  $("appUrl").value = appUrl || "http://127.0.0.1:4517";
  $("token").value = token || "";
});

$("save").addEventListener("click", async () => {
  const raw = $("appUrl").value.trim();
  let origin;
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname)) origin = u.origin;
  } catch {}
  if (!origin) {
    $("status").textContent = "The address must be http://127.0.0.1:<port> or http://localhost:<port>.";
    return;
  }
  await chrome.storage.local.set({ appUrl: origin, token: $("token").value.trim() });
  $("status").textContent = "Saved.";
});
