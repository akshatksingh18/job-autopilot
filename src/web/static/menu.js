// The menu's size and the light or dark look, on every page of the app and on the people pages: kept in this
// browser, and set before the page is drawn.
{
  const root = document.documentElement;
  const read = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const keep = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  };

  // "light", "dark", or anything else for the same as the computer.
  const system = matchMedia("(prefers-color-scheme: dark)");
  const picked = () => (["light", "dark"].includes(read("theme")) ? read("theme") : "system");
  const showLook = () => {
    root.dataset.theme = picked() === "system" ? (system.matches ? "dark" : "light") : picked();
    const dark = root.dataset.theme === "dark";
    const button = document.getElementById("look");
    if (button) {
      button.title = dark ? "Switch to light mode" : "Switch to dark mode";
      button.querySelector(".lbl").textContent = dark ? "Light mode" : "Dark mode";
    }
    for (const radio of document.querySelectorAll("input[name=look]")) radio.checked = radio.value === picked();
  };
  const pick = (look) => {
    keep("theme", look);
    showLook();
  };
  system.addEventListener("change", showLook);
  // Another open page of the app follows along.
  addEventListener("storage", (e) => e.key === "theme" && showLook());

  const showSize = () => document.getElementById("menusize")?.setAttribute("aria-expanded", String(root.dataset.menu !== "small"));
  if (read("menu") === "small") root.dataset.menu = "small";
  root.dataset.js = "";
  showLook();
  document.addEventListener("DOMContentLoaded", () => {
    showSize();
    showLook();
  });
  document.addEventListener("change", (e) => e.target.matches?.("input[name=look]") && pick(e.target.value));
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("#look")) return pick(root.dataset.theme === "dark" ? "light" : "dark");
    if (!e.target.closest?.("#menusize")) return;
    if (root.dataset.menu === "small") delete root.dataset.menu;
    else root.dataset.menu = "small";
    keep("menu", root.dataset.menu ?? "");
    showSize();
  });
}
