// Small progressive enhancements; every page works without this script.
const $ = (selector, from = document) => from.querySelector(selector);
const all = (selector, from = document) => [...from.querySelectorAll(selector)];

document.addEventListener("change", (e) => {
  const el = e.target;
  if (el instanceof HTMLSelectElement && el.hasAttribute("data-autosubmit")) el.form?.submit();
});
document.addEventListener("submit", (e) => {
  const form = e.target;
  if (form instanceof HTMLFormElement && form.dataset.confirm && !window.confirm(form.dataset.confirm)) e.preventDefault();
});

// A form that was not saved comes back as it was typed. It is kept in this tab, only until the next page.
document.addEventListener("submit", (e) => {
  const form = e.target;
  if (e.defaultPrevented || form.method !== "post") return;
  const typed = [...new FormData(form)].filter(([name, value]) => name !== "csrf" && typeof value === "string");
  try {
    sessionStorage.setItem("typed", JSON.stringify({ to: form.getAttribute("action"), typed, at: location.hash }));
  } catch {} // Too long to keep.
});
const kept = JSON.parse(sessionStorage.getItem("typed") ?? "null");
sessionStorage.removeItem("typed");
if (kept && $(".flash[data-refused]")) {
  if (!location.hash && kept.at) history.replaceState(null, "", kept.at);
  const typed = (name) => kept.typed.filter(([n]) => n === name).map(([, value]) => value);
  const same = (form) => form.getAttribute("action") === kept.to && all("input[type=hidden]:not([name=csrf])", form).every((i) => typed(i.name).includes(i.value));
  const form = all("form").find(same);
  for (const el of form?.elements ?? []) {
    if (!el.name || ["hidden", "file", "submit"].includes(el.type)) continue;
    if (el.type === "checkbox" || el.type === "radio") el.checked = typed(el.name).includes(el.value);
    else if (typed(el.name).length) el.value = typed(el.name)[0];
  }
  for (let box = form?.closest("details"); box; box = box.parentElement.closest("details")) box.open = true;
}

// On a phone the tabs are one row that slides: start it at the tab you are on.
for (const on of all(".tabs .on")) if (on.offsetLeft + on.offsetWidth > on.parentElement.clientWidth) on.parentElement.scrollLeft = on.offsetLeft - on.parentElement.offsetLeft - 40;

// One part of a page at a time, chosen by the address: a link to anything inside a part opens that part.
const partLinks = all("[data-parts] a");
const parts = partLinks.map((a) => document.getElementById(a.hash.slice(1)));
function showPart() {
  if (!parts.length) return;
  const id = decodeURIComponent(location.hash.slice(1));
  const target = id ? document.getElementById(id) : null;
  const at = Math.max(0, parts.findIndex((p) => p && target && p.contains(target)));
  parts.forEach((p, i) => p && (p.hidden = i !== at));
  partLinks.forEach((a, i) => {
    a.classList.toggle("on", i === at);
    if (i === at) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  });
  for (let d = target?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  if (target && target !== parts[at]) target.scrollIntoView();
  else if (target) scrollTo(0, 0);
}
addEventListener("hashchange", showPart);
showPart();
// A link into a folded part of any other page opens it too.
if (!parts.length && location.hash) {
  const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  for (let d = target?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  target?.scrollIntoView();
}

// Employer calling opens beside the page instead of leaving it.
const drawer = $("#drawer");
let openedFrom;
async function openDrawer(href, from) {
  // Claude is told which job is open, so "this job" means that one.
  if (from?.dataset.drawer === "ask" && location.pathname.startsWith("/job/")) href += `?${new URLSearchParams({ from: location.pathname })}`;
  const res = await fetch(href).catch(() => undefined);
  const page = res?.ok ? new DOMParser().parseFromString(await res.text(), "text/html") : undefined;
  const content = page && $("#content", page);
  if (!content) return void (location.href = href);
  openedFrom = from ?? openedFrom;
  const close = Object.assign(document.createElement("button"), { type: "button", className: "ghost", textContent: "Close" });
  close.addEventListener("click", closeDrawer);
  const bar = Object.assign(document.createElement("div"), { className: "close" });
  bar.append(close);
  const title = document.createElement("h2");
  title.textContent = $("h1", page)?.textContent ?? "";
  drawer.replaceChildren(bar, title, ...content.childNodes);
  drawer.hidden = false;
  (drawer.querySelector("input[type=search], input[name=q]:not([type=hidden]), textarea") ?? close).focus();
}
function closeDrawer() {
  // Something was changed in here, so the page behind is out of date.
  if (drawer.dataset.changed) return void location.reload();
  drawer.hidden = true;
  drawer.replaceChildren();
  openedFrom?.focus();
}
document.addEventListener("click", (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  const a = e.target instanceof Element ? e.target.closest("a") : null;
  if (!a) return;
  const inDrawer = drawer?.contains(a) && new URL(a.href).pathname.startsWith("/call");
  if (a.hasAttribute("data-drawer") || inDrawer) {
    e.preventDefault();
    openDrawer(a.href, inDrawer ? undefined : a);
  }
});
// The search inside the drawer stays in it.
drawer?.addEventListener("submit", (e) => {
  const form = e.target;
  if (form.method !== "get" || !new URL(form.action).pathname.startsWith("/call")) return;
  e.preventDefault();
  openDrawer(`${form.action}?${new URLSearchParams(new FormData(form))}`);
});

// A form that names a part of the page changes only that part: the checklist, and the chat with Claude.
document.addEventListener("submit", async (e) => {
  const form = e.target;
  const part = form.dataset.swap;
  if (!part || e.defaultPrevented) return;
  e.preventDefault();
  const old = form.closest(part);
  if (!old || old.hasAttribute("aria-busy")) return;
  const sent = new URLSearchParams(new FormData(form, e.submitter));
  old.setAttribute("aria-busy", "true");
  if (form.getAttribute("action") === "/ask") {
    const messages = $(".msgs", old);
    if (!$(".me", messages)) messages.replaceChildren();
    messages.append(Object.assign(document.createElement("p"), { className: "me", textContent: sent.get("q") }), Object.assign(document.createElement("p"), { className: "s", textContent: "Claude is looking. This can take a minute." }));
    for (const el of all("button, textarea", old)) el.disabled = true;
    messages.lastChild.scrollIntoView({ block: "nearest" });
  }
  const res = await fetch(form.action, { method: "POST", body: sent }).catch(() => undefined);
  const page = res?.ok ? new DOMParser().parseFromString(await res.text(), "text/html") : undefined;
  const next = page && $(part, page);
  if (!next) return void location.reload();
  old.replaceWith(next);
  if (/^\/ask\/(do|undo)$/.test(form.getAttribute("action"))) next.closest(".drawer")?.setAttribute("data-changed", "1");
  $(".flash")?.remove();
  const said = $(".flash", page);
  if (said) $("#content").before(said);
  // The keyboard stays where it was.
  const key = sent.get("key");
  if (key) all("input[name=key]", next).find((i) => i.value === key)?.form.querySelector("button").focus({ preventScroll: true });
  const box = $("textarea", next);
  if (box) {
    box.focus({ preventScroll: true });
    all(".me", next).at(-1)?.scrollIntoView({ block: "start" });
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.shiftKey || e.isComposing || !(e.target instanceof Element) || !e.target.matches(".ask textarea")) return;
  e.preventDefault();
  e.target.form.requestSubmit();
});

// Copy buttons beside text meant to be pasted elsewhere.
document.addEventListener("click", async (e) => {
  const button = e.target instanceof Element ? e.target.closest("[data-copy]") : null;
  if (!button) return;
  const text = button.previousElementSibling;
  const copied = await navigator.clipboard.writeText(text.textContent).then(() => true, () => false);
  if (!copied) getSelection().selectAllChildren(text);
  button.textContent = copied ? "Copied" : "Press Ctrl+C";
  setTimeout(() => (button.textContent = "Copy"), 2000);
});

// Parts of a page that change while something runs in the background: fetched again until it ends.
const watch = async () => {
  const at = document.querySelector("[data-watch]");
  if (!at) return;
  if (!document.hidden) {
    const page = await fetch(at.dataset.watch).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    const parts = new DOMParser().parseFromString(page, "text/html").body.children;
    // Someone about to press a button in a part keeps it until the next look.
    for (const part of [...parts]) {
      const old = document.getElementById(part.id);
      if (old && !old.contains(document.activeElement)) old.replaceWith(part);
    }
  }
  setTimeout(watch, 4000);
};
setTimeout(watch, 4000);

// The words searched for in the guide, marked where they stand.
for (const doc of all("[data-mark]")) {
  const words = doc.dataset.mark.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) continue;
  const found = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  const texts = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (texts.nextNode()) nodes.push(texts.currentNode);
  for (const node of nodes) {
    let at = 0;
    const bits = [];
    for (const m of node.data.matchAll(found)) {
      bits.push(node.data.slice(at, m.index), Object.assign(document.createElement("mark"), { textContent: m[0] }));
      at = m.index + m[0].length;
    }
    if (bits.length) node.replaceWith(...bits, node.data.slice(at));
  }
}

// Find: results as you type.
const find = $("[data-find]");
const hits = $(".find .hits");
let asked = 0;
let timer;
async function look() {
  const mine = ++asked;
  const q = find.value.trim();
  if (!q) return void (hits.hidden = true);
  const res = await fetch(`/find?${new URLSearchParams({ q })}`, { headers: { accept: "application/json" } }).catch(() => undefined);
  if (!res?.ok || mine !== asked) return;
  const rows = await res.json();
  hits.replaceChildren(
    ...rows.map((h) => {
      const a = Object.assign(document.createElement("a"), { href: h.href, textContent: h.label });
      const note = Object.assign(document.createElement("div"), { className: "s", textContent: h.note });
      a.append(note);
      return a;
    }),
  );
  if (!rows.length) hits.append(Object.assign(document.createElement("span"), { textContent: "Nothing found." }));
  hits.hidden = false;
}
find?.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(look, 120);
});
find?.form.addEventListener("keydown", (e) => {
  const rows = all("a", hits);
  if (!rows.length || hits.hidden || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
  e.preventDefault();
  const at = rows.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
  (at < 0 ? find : rows[Math.min(at, rows.length - 1)]).focus();
});
document.addEventListener("click", (e) => {
  if (hits && !e.target.closest(".find")) hits.hidden = true;
  for (const d of all("details.more[open]")) if (!d.contains(e.target)) d.open = false;
});

// The board: dropping a card in a column presses that column's button in the card.
let dragged;
for (const card of all("[data-card]")) {
  card.addEventListener("dragstart", (e) => {
    dragged = card;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", $("a", card).textContent);
    card.classList.add("dragging");
  });
  card.addEventListener("dragend", () => {
    dragged = undefined;
    card.classList.remove("dragging");
    for (const c of all(".column.over")) c.classList.remove("over");
  });
}
for (const column of all("[data-stage]")) {
  const takes = () => dragged && !column.contains(dragged);
  column.addEventListener("dragover", (e) => {
    if (!takes()) return;
    e.preventDefault();
    column.classList.add("over");
  });
  column.addEventListener("dragleave", (e) => {
    if (!column.contains(e.relatedTarget)) column.classList.remove("over");
  });
  column.addEventListener("drop", (e) => {
    if (!takes()) return;
    e.preventDefault();
    all("button[name=stage]", dragged).find((b) => b.value === column.dataset.stage)?.click();
  });
}

// The list of jobs with its reading pane: a click or J and K read a job beside the list.
const list = $("[data-picks]");
const rows = list ? all(".pick", list) : [];
const pane = $("#pane");
const PLACE = "triage-row";
let current = 0;
let wanted = 0;
const paneShown = () => pane && getComputedStyle(pane).display !== "none";
async function select(index) {
  const next = Math.max(0, Math.min(rows.length - 1, index));
  rows[current]?.classList.remove("on");
  current = next;
  rows[current].classList.add("on");
  rows[current].scrollIntoView({ block: "nearest" });
  if (!paneShown()) return;
  const mine = ++wanted;
  const res = await fetch(`/job/${rows[current].dataset.job}/pane?${new URLSearchParams({ back: list.dataset.back })}`).catch(() => undefined);
  if (mine !== wanted) return;
  if (!res?.ok) return void (location.href = rows[current].href);
  // The server escapes every part of a posting, the same as in a full page.
  pane.innerHTML = await res.text();
  pane.scrollTop = 0;
}
rows.forEach((row, i) =>
  row.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !paneShown()) return;
    e.preventDefault();
    select(i);
  }),
);
// Saving, passing or undoing reloads the page; come back to the same place in the list.
const place = sessionStorage.getItem(PLACE);
sessionStorage.removeItem(PLACE);
if (place !== null && rows.length && Number(place) > 0) select(Number(place));
pane?.addEventListener("submit", () => sessionStorage.setItem(PLACE, String(current)));

// A clock for saying an answer aloud. Nothing is recorded.
for (const button of all("[data-timer]")) {
  const clock = $("[data-clock]", button.parentElement);
  const label = button.textContent;
  let ticking;
  button.addEventListener("click", () => {
    if (ticking) {
      clearInterval(ticking);
      ticking = undefined;
      button.textContent = label;
      return;
    }
    const from = Date.now();
    const show = () => {
      const s = Math.floor((Date.now() - from) / 1000);
      clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}${s >= 150 ? ", time to finish" : ""}`;
    };
    show();
    ticking = setInterval(show, 500);
    button.textContent = "Stop the clock";
  });
}

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && find) {
    e.preventDefault();
    find.focus();
    find.select();
    return;
  }
  if (e.key === "Escape") {
    if (drawer && !drawer.hidden) closeDrawer();
    else if (hits && !hits.hidden) hits.hidden = true;
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof Element && e.target.closest("input, select, textarea, [contenteditable]")) return;
  const key = e.key.toLowerCase();
  if (key === "u" && !e.repeat && $("#undo")) {
    if (rows.length) sessionStorage.setItem(PLACE, String(current));
    return void $("#undo button").click();
  }
  if (drawer && !drawer.hidden) return;
  const openPass = (from, event) => {
    const pass = $("details.pass", from);
    if (!pass) return;
    event.preventDefault();
    pass.open = true;
    all("button", pass).at(-1)?.focus();
  };
  // One job at a time: the same keys act on the job shown.
  const deciding = $("[data-decide]");
  if (deciding) {
    if (e.repeat) return;
    if (key === "s") $('button[value="saved"]', deciding)?.click();
    else if (key === "d") openPass(deciding, e);
    else if (key === "o") $("a.open", deciding)?.click();
    else if (key === "arrowright") $("[data-later]", deciding)?.click();
    return;
  }
  if (!rows.length) return;
  if (key === "j") select(current + 1);
  else if (key === "k") select(current - 1);
  else if (e.repeat) return;
  else if (key === "o") location.href = rows[current].href;
  else if (key === "s") $('button[value="saved"]', pane)?.click();
  else if (key === "d") openPass(pane, e);
});
