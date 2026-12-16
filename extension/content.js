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
    // The same words often come from both a <label> and aria attributes; keep them once.
    const add = (t) => t && !parts.some((p) => F.norm(p).includes(F.norm(t))) && parts.push(t);
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) add(text(l));
    }
    const ids = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
    for (const id of ids) add(text(document.getElementById(id)));
    add(el.getAttribute("aria-label"));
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

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Searchable dropdowns (React Select on Greenhouse and others): an <input role="combobox"> whose
  // options appear in a listbox only after the control is opened.
  const isCombo = (el) => el instanceof HTMLInputElement && el.getAttribute("role") === "combobox" && !el.closest(".iti");
  const comboControl = (el) => el.closest("[class*='control']") || el.parentElement;
  // Ashby's location and country boxes keep the chosen suggestion as the input's own text.
  const isAutocomplete = (el) => el.classList.contains("ashby-application-form-input-autocomplete");
  const comboHasValue = (el) =>
    isAutocomplete(el) ? !!el.value.trim() : !!comboControl(el).querySelector("[class*='single-value'], [class*='singleValue'], [class*='multi-value'], [class*='multiValue']");

  function listboxOf(el) {
    const id = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
    return (id && document.getElementById(id)) || (el.id && document.getElementById(`react-select-${el.id}-listbox`)) || null;
  }

  const optionsOf = (el) => [...(listboxOf(el)?.querySelectorAll("[role=option]") ?? [])].filter((o) => o.getAttribute("aria-disabled") !== "true");

  function pointer(el, types) {
    for (const t of types) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0 }));
  }

  function typeInto(el, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function closeCombo(el) {
    for (const t of ["keydown", "keyup"]) el.dispatchEvent(new KeyboardEvent(t, { key: "Escape", bubbles: true, cancelable: true }));
    el.blur();
  }

  /** Waits up to `ms` for an option that `choose` accepts; returns the option or undefined. */
  async function awaitOption(el, choose, ms) {
    for (let t = 0; ; t += 150) {
      const opts = optionsOf(el);
      const i = opts.length ? choose(opts.map(text)) : -1;
      if (i >= 0) return opts[i];
      if (t >= ms) return undefined;
      await wait(150);
    }
  }

  /** Opens the dropdown, picks the matching option (typing to search when needed) and closes it. */
  async function fillCombo(el, value, kind) {
    const location = kind === "location";
    const pick = kind === "country" ? F.chooseCountry : F.chooseOption;
    const choose = (texts) => (location ? F.chooseLocation(texts, value) : pick(texts, value));
    if (isAutocomplete(el)) el.focus();
    pointer(comboControl(el), ["mousedown", "mouseup", "click"]);
    let opt = await awaitOption(el, choose, 600);
    let typed = false;
    if (!opt && (location || !optionsOf(el).length)) {
      typeInto(el, location ? F.locationQuery(value) : value);
      typed = true;
      opt = await awaitOption(el, choose, 3000);
    }
    if (!opt) {
      if (typed) typeInto(el, "");
      closeCombo(el);
      return false;
    }
    const chosen = text(opt);
    pointer(opt, ["mousemove", "mouseover", "click"]);
    await wait(80);
    if (el.getAttribute("aria-expanded") === "true") closeCombo(el);
    // Typed text that was never picked would look like an answer, so it is cleared.
    if (isAutocomplete(el) ? el.value.replace(/\s+/g, " ").trim() !== chosen : !comboHasValue(el)) {
      if (isAutocomplete(el)) typeInto(el, "");
      return false;
    }
    mark(comboControl(el));
    el.dataset.japFilled = "1";
    return true;
  }

  // Yes/no answered with toggle buttons (Ashby): buttons with aria-pressed in one question block.
  function buttonGroups() {
    const groups = new Map();
    for (const b of document.querySelectorAll("button[aria-pressed]")) {
      if (!visible(b) || b.disabled || !b.parentElement) continue;
      if (!groups.has(b.parentElement)) groups.set(b.parentElement, []);
      groups.get(b.parentElement).push(b);
    }
    return [...groups.values()].filter((g) => g.length >= 2 && g.length <= 6);
  }

  function questionFor(el) {
    let p = el.parentElement;
    for (let i = 0; p && i < 4; i++, p = p.parentElement) {
      const l = p.querySelector("label, legend");
      if (l && !l.contains(el)) return text(l);
    }
    return "";
  }

  async function fill(pack) {
    const filled = [];
    const left = [];
    const note = (label, required) => required && left.push(label || "Unlabelled field");
    // Questions nothing stored could answer; the app lists them so an answer can be saved once.
    const asked = new Set();
    const unanswered = (label, hints, got) => label && !got.skip && got.value === undefined && F.classifyField(label, hints) === null && asked.add(label);
    const combos = [];

    for (const el of document.querySelectorAll("input, textarea, select")) {
      if (el.disabled || el.readOnly || !visible(el) || el.dataset.japFilled) continue;
      // Helper inputs that dropdown widgets keep for validation are hidden from people and skipped.
      if (el.getAttribute("aria-hidden") === "true" || el.tabIndex < 0) continue;
      const type = (el.type || "").toLowerCase();
      if (["hidden", "submit", "button", "reset", "image", "file", "password", "checkbox", "radio", "search"].includes(type)) continue;
      if (el.closest("[class*='captcha'], [id*='captcha'], .g-recaptcha, .h-captcha")) continue;
      if (el.getAttribute("role") === "combobox" && el instanceof HTMLInputElement) {
        if (isCombo(el)) combos.push(el);
        continue;
      }
      const label = labelOf(el);
      const required = el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test(label);
      if (el instanceof HTMLSelectElement ? el.selectedIndex > 0 && el.value : el.value.trim()) continue;
      const got = answerFor(label, hintsOf(el), pack);
      unanswered(label, hintsOf(el), got);
      if (got.skip || got.value === undefined) {
        note(label, required);
        continue;
      }
      if (el instanceof HTMLSelectElement) {
        const opts = [...el.options];
        const pick = F.classifyField(label, hintsOf(el)) === "country" ? F.chooseCountry : F.chooseOption;
        const i = pick(opts.map((o) => o.textContent), got.value);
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
      unanswered(question, "", got);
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

    // Toggle-button questions. A button that could submit a form is never pressed.
    for (const buttons of buttonGroups()) {
      if (buttons.some((b) => b.getAttribute("aria-pressed") === "true")) continue;
      const question = questionFor(buttons[0]);
      if (!question) continue;
      const required = /\*\s*$/.test(question);
      const got = answerFor(question, "", pack);
      unanswered(question, "", got);
      if (got.skip || got.value === undefined) {
        note(question, required);
        continue;
      }
      const i = F.chooseOption(buttons.map(text), got.value);
      const b = buttons[i];
      if (!b || (b.form && b.type !== "button")) {
        note(question, required);
        continue;
      }
      b.click();
      mark(b);
      filled.push(question);
    }

    // Dropdowns last, one at a time, since each opens a menu.
    for (const el of combos) {
      if (!visible(el) || el.disabled || comboHasValue(el)) continue;
      const label = labelOf(el);
      const required = el.getAttribute("aria-required") === "true" || /\*\s*$/.test(label);
      const kind = F.classifyField(label, "");
      const got = answerFor(label, "", pack);
      unanswered(label, "", got);
      if (got.skip || got.value === undefined || !(await fillCombo(el, got.value, kind))) {
        note(label, required);
        continue;
      }
      filled.push(label);
    }
    return { filled, left, asked: [...asked].slice(0, 40) };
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
    .stop { color: #b3372e; font-weight: 600; }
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
    chrome.runtime.sendMessage({ type: "jap-fill", url: location.href }, async (res) => {
      if (chrome.runtime.lastError || !res) {
        msg.textContent = "The extension could not answer; reload the page and try again.";
        return;
      }
      if (res.error) {
        msg.textContent = res.error;
        return;
      }
      msg.textContent = "Filling\u2026";
      const { filled, left, asked } = await fill(res.pack);
      msg.replaceChildren();
      const head = document.createElement("div");
      const job = res.pack.job;
      head.textContent = `${filled.length} field${filled.length === 1 ? "" : "s"} filled${job ? ` for ${job.title} at ${job.company}` : ""}. Check them before you submit. On a form with several steps, press Fill again on each step.`;
      msg.append(head);
      const checks = res.pack.checks ?? [];
      if (checks.length) {
        const title = document.createElement("div");
        title.textContent = "Before you submit:";
        const ul = document.createElement("ul");
        for (const c of checks) {
          const li = document.createElement("li");
          li.className = c.level === "stop" ? "stop" : "";
          li.textContent = c.text;
          ul.append(li);
        }
        msg.prepend(title, ul);
      }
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
      if ((job && filled.length) || asked.length) {
        // Puts the job in the app's pipeline as "Applying" (only if it was new or saved) and hands
        // over the wording of the questions left without an answer.
        chrome.runtime.sendMessage({ type: "jap-log", url: location.href, filled: filled.length, questions: asked }, (r) => {
          if (chrome.runtime.lastError || !r) return;
          const say = (words) => {
            const line = document.createElement("div");
            line.className = "muted";
            line.textContent = words;
            msg.append(line);
          };
          if (r.recorded) say("Marked as Applying in Job Autopilot.");
          if (r.questions) say(`${r.questions} question${r.questions === 1 ? "" : "s"} without a saved answer ${r.questions === 1 ? "is" : "are"} listed under Materials in the app.`);
        });
      }
    });
  });

  // Only show the button where the page has a form to fill (the top frame or an embedded form).
  let pending = false;
  const show = () => {
    pending = false;
    if (hidden || host.isConnected) return;
    if (document.querySelector("input[type=email], input[type=tel], input[name*=name i], textarea, [aria-required=true], input[required]")) document.documentElement.append(host);
  };
  show();
  new MutationObserver(() => {
    if (!pending && !hidden && !host.isConnected) {
      pending = true;
      setTimeout(show, 300);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
