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

  // Voluntary self-identification blocks: not filled, not listed and not reported, whatever they ask
  // (a "Name" box there signs the disability form).
  const SELF_ID = "[class*='eeo' i], [id*='eeo' i], [name*='eeo' i], [class*='demographic' i], [id*='demographic' i], [name^='surveysResponses'], .candidate-location";
  const isSelfId = (el) => !!el.closest(SELF_ID);

  /** A text box placed where nobody can see it: a trap for bots, which a real person leaves empty. */
  function offPage(el) {
    const r = el.getBoundingClientRect();
    return r.width <= 1 || r.height <= 1 || r.right + window.scrollX <= 0 || r.bottom + window.scrollY <= 0;
  }

  const STAR = /\s*[*\u2731]\s*$/;

  /** The words of a label wrapped around its field, without the field's own choices and messages. */
  function wrapperText(wrap, el) {
    const inner = wrap.querySelector("[class*='label']");
    if (inner && !inner.contains(el) && text(inner)) return text(inner);
    const copy = wrap.cloneNode(true);
    for (const c of copy.querySelectorAll("select, textarea, script, style")) c.remove();
    return text(copy);
  }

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
      if (wrap) parts.push(wrapperText(wrap, el));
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

  function unmark(el) {
    el.style.outline = "";
    el.style.outlineOffset = "";
    delete el.dataset.japFilled;
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Searchable dropdowns (React Select on Greenhouse and others): an <input role="combobox"> whose
  // options appear in a listbox only after the control is opened.
  const isCombo = (el) => el instanceof HTMLInputElement && el.getAttribute("role") === "combobox" && !el.closest(".iti");
  const comboControl = (el) => el.closest("[class*='control']") || el.parentElement;
  // Ashby's location and country boxes keep the chosen suggestion as the input's own text.
  const isAutocomplete = (el) => el.classList.contains("ashby-application-form-input-autocomplete");
  // Lever's location box keeps only a suggestion picked from its list; it empties text typed and left.
  const isLeverLocation = (el) => el.matches("input.location-input") && !!document.getElementById("selected-location");
  const comboHasValue = (el) =>
    isAutocomplete(el) || isLeverLocation(el) ? !!el.value.trim() : !!comboControl(el).querySelector("[class*='single-value'], [class*='singleValue'], [class*='multi-value'], [class*='multiValue']");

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
  async function awaitOption(list, choose, ms) {
    for (let t = 0; ; t += 150) {
      const opts = list();
      const i = opts.length ? choose(opts.map(text)) : -1;
      if (i >= 0) return opts[i];
      if (t >= ms) return undefined;
      await wait(150);
    }
  }

  /** Opens the dropdown, picks the matching option (typing to search when needed) and closes it. */
  async function fillCombo(el, value, kind) {
    const location = kind === "location";
    const pick = F.pickerFor(kind);
    const choose = (texts) => (location ? F.chooseLocation(texts, value) : pick(texts, value));
    if (isAutocomplete(el)) el.focus();
    pointer(comboControl(el), ["mousedown", "mouseup", "click"]);
    let opt = await awaitOption(() => optionsOf(el), choose, 600);
    let typed = false;
    if (!opt && (location || !optionsOf(el).length)) {
      typeInto(el, location ? F.locationQuery(value) : value);
      typed = true;
      opt = await awaitOption(() => optionsOf(el), choose, 3000);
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

  /** Searches Lever's location box and picks the matching suggestion; leaves the box empty without one. */
  async function fillLeverLocation(el, value) {
    el.focus();
    for (const query of new Set([value, F.locationQuery(value)])) {
      typeInto(el, query);
      // The page searches when a key goes down, not when the text changes.
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      const opt = await awaitOption(() => [...el.parentElement.querySelectorAll(".dropdown-location")], (texts) => F.chooseLocation(texts, value), 3000);
      if (!opt) continue;
      const chosen = text(opt);
      pointer(opt, ["mousedown"]);
      if (el.value.replace(/\s+/g, " ").trim() !== chosen) break;
      el.blur();
      mark(el);
      return true;
    }
    typeInto(el, "");
    el.blur();
    return false;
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

  /**
   * The question above a set of choices: the nearest label that is not one of the choices' own.
   * The search ends where another field begins, so a set without a label never takes its neighbour's.
   */
  function questionFor(choices) {
    const own = (l) => choices.some((c) => l.contains(c) || (c.id && l.htmlFor === c.id));
    const another = (p) => [...p.querySelectorAll("input, textarea, select, button[aria-pressed]")].some((f) => !choices.includes(f) && f.type !== "hidden" && f.tabIndex >= 0 && visible(f));
    for (let p = choices[0].parentElement; p && p !== document.body; p = p.parentElement) {
      if (!choices.every((c) => p.contains(c))) continue;
      if (another(p)) break;
      const l = [...p.querySelectorAll("legend, label, [class*='label']")].find((x) => !own(x) && !x.closest("label:has(input)") && text(x));
      if (l) return { question: text(l), required: STAR.test(text(l)) || /required/i.test(l.className) || choices.some((c) => c.required) };
    }
    return { question: "", required: choices.some((c) => c.required) };
  }

  // Pages sometimes undo a filled field a moment later: a form that redraws itself, a box that rejects
  // the answer. Long enough for that to show, short enough not to be noticed.
  const SETTLE_MS = 500;

  /** The element now on the page for one that was filled; a redrawn form may have replaced it. */
  const current = (el) => (el.isConnected ? el : el.id ? document.getElementById(el.id) : null);

  /** What went wrong with a filled text box or native list. A field that left the page has nothing to say. */
  function textTrouble(el, value) {
    const now = current(el);
    return now ? F.fieldTrouble(value, now.value ?? "", { invalid: now.getAttribute("aria-invalid") === "true" }) : undefined;
  }

  async function fill(pack) {
    // Each filled field with a way to read it back, and those that did not take the answer.
    const filled = [];
    const trouble = [];
    const left = [];
    const note = (label, required, el) => required && left.push({ label: label.replace(STAR, "") || "Unlabelled field", el });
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
      if (el.closest("[class*='captcha'], [id*='captcha'], .g-recaptcha, .h-captcha") || isSelfId(el)) continue;
      if (isLeverLocation(el)) {
        combos.push(el);
        continue;
      }
      if (el.getAttribute("role") === "combobox" && el instanceof HTMLInputElement) {
        if (isCombo(el)) combos.push(el);
        continue;
      }
      if (!(el instanceof HTMLSelectElement) && offPage(el)) continue;
      const label = labelOf(el);
      const required = el.required || el.getAttribute("aria-required") === "true" || STAR.test(label);
      if (el instanceof HTMLSelectElement ? el.selectedIndex > 0 && el.value : el.value.trim()) continue;
      const got = F.answerFor(label, hintsOf(el), pack, type);
      unanswered(label, hintsOf(el), got);
      if (got.skip || got.value === undefined || !F.fitsInput(type, got.value)) {
        note(label, required, el);
        continue;
      }
      if (el instanceof HTMLSelectElement) {
        const opts = [...el.options];
        const pick = F.pickerFor(F.classifyField(label, hintsOf(el)));
        const i = pick(opts.map((o) => o.textContent), got.value);
        if (i < 0) {
          note(label, required, el);
          continue;
        }
        const value = opts[i].value;
        setValue(el, value);
        filled.push({ label, mark: el, read: () => textTrouble(el, value) });
      } else {
        if (el.maxLength > 0 && got.value.length > el.maxLength) {
          trouble.push({ label, el, why: `your answer has ${got.value.length} characters and the box takes ${el.maxLength}` });
          continue;
        }
        setValue(el, got.value);
        filled.push({ label, mark: el, read: () => textTrouble(el, got.value) });
      }
    }

    // Yes/no questions asked as radio buttons.
    const groups = new Map();
    for (const r of document.querySelectorAll("input[type=radio]")) {
      if (!r.name || r.disabled || !visible(r) || isSelfId(r)) continue;
      if (!groups.has(r.name)) groups.set(r.name, []);
      groups.get(r.name).push(r);
    }
    for (const radios of groups.values()) {
      if (radios.some((r) => r.checked)) continue;
      const { question, required } = questionFor(radios);
      const got = F.answerFor(question, "", pack);
      unanswered(question, "", got);
      if (got.skip || got.value === undefined) {
        note(question, required, radios[0]);
        continue;
      }
      const pick = F.pickerFor(F.classifyField(question, ""));
      const i = pick(radios.map((r) => text(r.closest("label")) || labelOf(r) || r.value), got.value);
      if (i < 0) {
        note(question, required, radios[0]);
        continue;
      }
      const radio = radios[i];
      check(radio);
      filled.push({ label: question, mark: radio.closest("label") || radio, read: () => (current(radio)?.checked === false ? "the page cleared the choice" : undefined) });
    }

    // Tick boxes are never ticked, only listed when the form insists on one.
    const ticks = new Map();
    for (const c of document.querySelectorAll("input[type=checkbox]")) {
      if (c.disabled || !visible(c) || c.tabIndex < 0 || isSelfId(c)) continue;
      const key = c.name || c;
      ticks.set(key, [...(ticks.get(key) ?? []), c]);
    }
    for (const boxes of ticks.values()) {
      if (boxes.some((c) => c.checked) || !boxes.some((c) => c.required || c.getAttribute("aria-required") === "true")) continue;
      note(questionFor(boxes).question || labelOf(boxes[0]), true, boxes[0]);
    }

    // Toggle-button questions. A button that could submit a form is never pressed.
    for (const buttons of buttonGroups()) {
      if (buttons.some((b) => b.getAttribute("aria-pressed") === "true")) continue;
      if (isSelfId(buttons[0])) continue;
      const { question, required } = questionFor(buttons);
      if (!question) continue;
      const got = F.answerFor(question, "", pack);
      unanswered(question, "", got);
      if (got.skip || got.value === undefined) {
        note(question, required, buttons[0]);
        continue;
      }
      const i = F.pickerFor(F.classifyField(question, ""))(buttons.map(text), got.value);
      const b = buttons[i];
      if (!b || (b.form && b.type !== "button")) {
        note(question, required, buttons[0]);
        continue;
      }
      b.click();
      mark(b);
      filled.push({ label: question, mark: b, read: () => (b.isConnected && b.getAttribute("aria-pressed") !== "true" ? "the page cleared the choice" : undefined) });
    }

    // Dropdowns last, one at a time, since each opens a menu.
    for (const el of combos) {
      if (!visible(el) || el.disabled || comboHasValue(el)) continue;
      const label = labelOf(el);
      const required = el.required || el.getAttribute("aria-required") === "true" || STAR.test(label);
      const kind = F.classifyField(label, "");
      const got = F.answerFor(label, "", pack);
      unanswered(label, "", got);
      const lever = isLeverLocation(el);
      if (got.skip || got.value === undefined || !(await (lever ? fillLeverLocation(el, got.value) : fillCombo(el, got.value, kind)))) {
        note(label, required, el);
        continue;
      }
      filled.push({ label, mark: lever ? el : comboControl(el), also: el, read: () => (el.isConnected && !comboHasValue(el) ? "the page cleared the choice" : undefined) });
    }

    if (filled.length) await wait(SETTLE_MS);
    const kept = filled.filter((f) => {
      const why = f.read();
      if (!why) return true;
      trouble.push({ label: f.label, el: current(f.also ?? f.mark), why });
      // Without its mark an emptied field is tried again by the next press.
      unmark(f.mark);
      const now = current(f.mark);
      if (now && now !== f.mark) unmark(now);
      if (f.also) unmark(f.also);
      return false;
    });
    left.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return { filled: kept.length, trouble, left, asked: [...asked].slice(0, 40) };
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
    button.jump { padding: 0; border: none; background: none; color: ${ACCENT}; text-align: left; text-decoration: underline; }
    .msg:empty { display: none; }
    .msg { margin-top: 8px; }
  </style>
  <div class="box"><button class="close" title="Hide">&times;</button><button class="go">Fill from Job Autopilot</button><div class="msg"></div></div>`;
  const msg = root.querySelector(".msg");

  /** A list entry whose words lead to the field on the page. */
  function fieldLine({ label, el }, why) {
    const li = document.createElement("li");
    const words = (label.replace(STAR, "") || "Unlabelled field").slice(0, 120);
    if (el) {
      const jump = document.createElement("button");
      jump.className = "jump";
      jump.textContent = words;
      jump.title = "Go to this question";
      jump.addEventListener("click", () => {
        (visible(el) ? el : el.parentElement)?.scrollIntoView({ block: "center" });
        el.focus({ preventScroll: true });
      });
      li.append(jump);
    } else li.append(words);
    if (why) li.append(`: ${why}`);
    return li;
  }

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
      const { filled, trouble, left, asked } = await fill(res.pack);
      msg.replaceChildren();
      const head = document.createElement("div");
      const job = res.pack.job;
      head.textContent = `${filled} field${filled === 1 ? "" : "s"} filled${job ? ` for ${job.title} at ${job.company}` : ""}. Check them before you submit. On a form with several steps, press Fill again on each step.`;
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
      if (res.pack.pay) {
        const line = document.createElement("div");
        line.className = "muted";
        line.textContent = `If it asks about pay: ${res.pack.pay}. Not filled for you.`;
        msg.append(line);
      }
      if (trouble.length) {
        const sub = document.createElement("div");
        sub.className = "stop";
        sub.textContent = "These did not take the answer:";
        const ul = document.createElement("ul");
        for (const t of trouble.slice(0, 30)) ul.append(fieldLine(t, t.why));
        msg.append(sub, ul);
      }
      if (left.length) {
        const sub = document.createElement("div");
        sub.className = "muted";
        sub.textContent = "Required and left for you:";
        const ul = document.createElement("ul");
        for (const l of left.slice(0, 30)) ul.append(fieldLine(l));
        msg.append(sub, ul);
      }
      if ((job && filled) || asked.length) {
        // Puts the job in the app's pipeline as "Applying" (only if it was new or saved) and hands
        // over the wording of the questions left without an answer.
        chrome.runtime.sendMessage({ type: "jap-log", url: location.href, filled, questions: asked }, (r) => {
          if (chrome.runtime.lastError || !r) return;
          const say = (words) => {
            const line = document.createElement("div");
            line.className = "muted";
            line.textContent = words;
            msg.append(line);
          };
          if (r.recorded) say("Marked as Applying in Job Autopilot.");
          if (r.questions) say(`${r.questions} question${r.questions === 1 ? "" : "s"} without a saved answer ${r.questions === 1 ? "is" : "are"} listed in the app under Settings, Resume and answers.`);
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
