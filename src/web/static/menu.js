// The menu's size, on every page of the app and on the people pages: kept in this browser, and set before the page is drawn.
{
  const KEY = "menu";
  const root = document.documentElement;
  const show = () => {
    const small = root.dataset.menu === "small";
    const button = document.getElementById("menusize");
    if (button) button.setAttribute("aria-expanded", String(!small));
  };
  try {
    if (localStorage.getItem(KEY) === "small") root.dataset.menu = "small";
  } catch {}
  document.addEventListener("DOMContentLoaded", show);
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("#menusize")) return;
    if (root.dataset.menu === "small") delete root.dataset.menu;
    else root.dataset.menu = "small";
    try {
      localStorage.setItem(KEY, root.dataset.menu ?? "");
    } catch {}
    show();
  });
}
