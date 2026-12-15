// Adds a "Fill from Job Autopilot" button to application pages. Filling happens only when the
// person presses it, only into empty fields, and never presses submit or touches uploads,
// captchas or voluntary self-identification questions.
"use strict";

(() => {
  if (window.__japFill) return;
  window.__japFill = true;
  const F = globalThis.JapFill;
  const ACCENT = "#0b5cad";

  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const text = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");

  function labelOf(el) {
    const parts = [];
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) parts.push(text(l));
    }
    const ids = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
    for (const id of ids) parts.push(text(document.getElementById(id)));
    if (el.getAttribute("aria-label")) parts.push(el.getAttribute("aria-label"));
    if (!parts.length) {
      const wrap = el.closest("label");
      if (wrap) parts.push(text(wrap));
    }
    if (!parts.length) {
      // Question blocks: the nearest ancestor that also holds a label or legend.
      let p = el.parentElement;
      for (let i = 0; p && i < 5; i++, p = p.parentElement) {
        const l = p.querySelector("label, legend, .application-label, [class*='label']");
        if (l && !l.contains(el)) {
          parts.push(text(l));
          break;
        }
      }
    }
    if (!parts.length && el.placeholder) parts.push(el.placeholder);
    return parts.join(" ").slice(0, 400);
  }

  const hintsOf = (el) => [el.getAttribute("autocomplete"), el.name, el.id, el.type === "email" || el.type === "tel" ? el.type : ""].filter(Boolean).join(" ");

  function setValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    mark(el);
  }

  function check(el) {
    el.click();
    if (!el.checked) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked").set.call(el, true);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    mark(el.closest("label") || el);
  }

  function mark(el) {
    el.style.outline = `2px solid ${ACCENT}`;
    el.style.outlineOffset = "1px";
    el.dataset.japFilled = "1";
  }

  /** The value for a field: a profile fact first, then a stored answer. */
  function answerFor(label, hints, pack) {
    const kind = F.classifyField(label, hints);
    if (kind === "skip") return { skip: true };
    if (kind) {
      const v = F.valueFor(kind, pack);
      if (v !== undefined) return { value: v };
    }
    const a = F.matchAnswer(label, pack.answers);
    return a ? { value: a.answer } : {};
  }

  function fill(pack) {
    const filled = [];
    const left = [];
    const note = (label, required) => required && left.push(label || "Unlabelled field");

    for (const el of document.querySelectorAll("input, textarea, select")) {
      if (el.disabled || el.readOnly || !visible(el) || el.dataset.japFilled) continue;
      const type = (el.type || "").toLowerCase();
      if (["hidden", "submit", "button", "reset", "image", "file", "password", "checkbox", "radio", "search"].includes(type)) continue;
      if (el.closest("[class*='captcha'], [id*='captcha'], .g-recaptcha, .h-captcha")) continue;
      const label = labelOf(el);
      const required = el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test(label);
      if (el instanceof HTMLSelectElement ? el.selectedIndex > 0 && el.value : el.value.trim()) continue;
      const got = answerFor(label, hintsOf(el), pack);
      if (got.skip || got.value === undefined) {
        note(label, required);
        continue;
      }
      if (el instanceof HTMLSelectElement) {
        const opts = [...el.options];
        const i = F.chooseOption(opts.map((o) => o.textContent), got.value);
        if (i < 0) {
          note(label, required);
          continue;
        }
        setValue(el, opts[i].value);
      } else {
        setValue(el, got.value);
      }
      filled.push(label);
    }

    // Yes/no questions asked as radio buttons.
    const groups = new Map();
    for (const r of document.querySelectorAll("input[type=radio]")) {
      if (!r.name || r.disabled || !visible(r)) continue;
      if (!groups.has(r.name)) groups.set(r.name, []);
      groups.get(r.name).push(r);
    }
    for (const radios of groups.values()) {
      if (radios.some((r) => r.checked)) continue;
      const box = radios[0].closest("fieldset") || radios[0].parentElement?.parentElement?.parentElement;
      const question = text(box?.querySelector("legend, label, [class*='label']")) || "";
      const required = radios.some((r) => r.required);
      const got = answerFor(question, "", pack);
      if (got.skip || got.value === undefined) {
        note(question, required);
        continue;
      }
      const i = F.chooseOption(radios.map((r) => text(r.closest("label")) || labelOf(r) || r.value), got.value);
      if (i < 0) {
        note(question, required);
        continue;
      }
      check(radios[i]);
      filled.push(question);
    }
    return { filled, left };
  }

  // The panel lives in a shadow root so the page's styles cannot change it.
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    :host { all: initial; }
    .box { font: 13px/1.45 system-ui, sans-serif; color: #1f2328; background: #fff; border: 1px solid #d0d7de; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,.12); padding: 10px 12px; max-width: 320px; }
    button { font: inherit; padding: 5px 12px; border-radius: 6px; border: 1px solid ${ACCENT}; background: ${ACCENT}; color: #fff; cursor: pointer; }
    button.close { background: none; border: none; color: #59636e; padding: 0 0 0 8px; float: right; }
    ul { margin: 6px 0 0; padding-left: 18px; max-height: 180px; overflow: auto; }
    .muted { color: #59636e; }
    .msg:empty { display: none; }
    .msg { margin-top: 8px; }
  </style>
  <div class="box"><button class="close" title="Hide">&times;</button><button class="go">Fill from Job Autopilot</button><div class="msg"></div></div>`;
  const msg = root.querySelector(".msg");
  let hidden = false;
  root.querySelector(".close").addEventListener("click", () => {
    hidden = true;
    host.remove();
  });
  root.querySelector(".go").addEventListener("click", () => {
    msg.textContent = "Asking Job Autopilot\u2026";
    chrome.runtime.sendMessage({ type: "jap-fill", url: location.href }, (res) => {
      if (chrome.runtime.lastError || !res) {
        msg.textContent = "The extension could not answer; reload the page and try again.";
        return;
      }
      if (res.error) {
        msg.textContent = res.error;
        return;
      }
      const { filled, left } = fill(res.pack);
      msg.replaceChildren();
      const head = document.createElement("div");
      const job = res.pack.job;
      head.textContent = `${filled.length} field${filled.length === 1 ? "" : "s"} filled${job ? ` for ${job.title} at ${job.company}` : ""}. Check them before you submit.`;
      msg.append(head);
      if (left.length) {
        const sub = document.createElement("div");
        sub.className = "muted";
        sub.textContent = "Required and left for you:";
        const ul = document.createElement("ul");
        for (const l of left.slice(0, 30)) {
          const li = document.createElement("li");
          li.textContent = l.slice(0, 120);
          ul.append(li);
        }
        msg.append(sub, ul);
      }
      if (job && filled.length) {
        // Puts the job in the app's pipeline as "Applying" (only if it was new or saved).
        chrome.runtime.sendMessage({ type: "jap-log", url: location.href, filled: filled.length }, (r) => {
          if (chrome.runtime.lastError || !r || !r.recorded) return;
          const done = document.createElement("div");
          done.className = "muted";
          done.textContent = "Marked as Applying in Job Autopilot.";
          msg.append(done);
        });
      }
    });
  });

  // Only show the button where the page has a form to fill (the top frame or an embedded form).
  let pending = false;
  const show = () => {
    pending = false;
    if (hidden || host.isConnected) return;
    if (document.querySelector("input[type=email], input[name*=name i], textarea")) document.documentElement.append(host);
  };
  show();
  new MutationObserver(() => {
    if (!pending && !hidden && !host.isConnected) {
      pending = true;
      setTimeout(show, 300);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
