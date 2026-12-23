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
  (drawer.querySelector("input[type=search], input[name=q]") ?? close).focus();
}
function closeDrawer() {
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
  if (!rows.length || (drawer && !drawer.hidden)) return;
  if (key === "j") select(current + 1);
  else if (key === "k") select(current - 1);
  else if (e.repeat) return;
  else if (key === "o") location.href = rows[current].href;
  else if (key === "s") $('button[value="saved"]', pane)?.click();
  else if (key === "d") {
    const pass = $("details.pass", pane);
    if (!pass) return;
    e.preventDefault();
    pass.open = true;
    all("button", pass).at(-1)?.focus();
  }
});
