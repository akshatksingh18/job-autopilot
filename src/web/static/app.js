// Small progressive enhancements; every page works without this script.
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el instanceof HTMLSelectElement && el.hasAttribute("data-autosubmit")) el.form?.submit();
});
document.addEventListener("submit", (e) => {
  const form = e.target;
  if (form instanceof HTMLFormElement && form.dataset.confirm && !window.confirm(form.dataset.confirm)) e.preventDefault();
});

// Inbox triage from the keyboard: j and k move, o opens, s saves, d dismisses, u undoes the last change.
const rows = [...document.querySelectorAll("table[data-keys] tbody tr")];
const PLACE = "triage-row";
let current = -1;
function select(index) {
  rows[current]?.classList.remove("selected");
  current = Math.max(0, Math.min(rows.length - 1, index));
  rows[current]?.classList.add("selected");
  rows[current]?.scrollIntoView({ block: "nearest" });
}
// Saving, dismissing or undoing reloads the page; come back to the same row.
const place = sessionStorage.getItem(PLACE);
sessionStorage.removeItem(PLACE);
if (place !== null && rows.length) select(Number(place));
function press(button) {
  if (!button) return;
  if (current >= 0) sessionStorage.setItem(PLACE, String(current));
  button.click();
}
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof Element && e.target.closest("input, select, textarea, [contenteditable]")) return;
  if (e.key === "j") select(current + 1);
  else if (e.key === "k") select(current - 1);
  else if (e.repeat) return;
  else if (e.key === "u") press(document.querySelector("#undo button"));
  else if (e.key === "o") rows[current]?.querySelector("a.title")?.click();
  else if (e.key === "s") press(rows[current]?.querySelector('button[value="saved"]'));
  else if (e.key === "d") press(rows[current]?.querySelector('button[value="dismissed"]'));
});
