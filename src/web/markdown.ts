// A small Markdown reader for the guide and Claude's answers. Everything is escaped first, so a file or an answer
// can only ever add the few tags written here.

import { plainHeading } from "../core/guide.ts";
import { esc, html, raw, safeUrl, type Raw } from "./html.ts";

export interface MarkdownOptions {
  /** Which links work: "web" for http(s) addresses, "app" only for a job's page in this app. */
  links: "web" | "app";
}

const plain = (label: string) => label.replace(/\*\*|`/g, "");
const HELD = "\uE000";
const LIST = /^\s*(?:[-*]|\d+[.)]) +/;
const OTHER = /^\s*(?:#{1,6} |```|>|(?:[-*]|\d+[.)]) |---+\s*$|\|)|^\s*$/;

function inline(text: string, o: MarkdownOptions): string {
  // Code and links are set aside while bold and italics are read, so nothing inside them changes.
  const held: string[] = [];
  const hold = (s: string) => `${HELD}${held.push(s) - 1}${HELD}`;
  const link = (label: string, href: string): string | undefined => {
    if (o.links === "app") return /^\/job\/\d+$/.test(href) ? hold(`<a href="${href}">${esc(plain(label))}</a>`) : undefined;
    const url = safeUrl(href);
    return url === "#" ? undefined : hold(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(plain(label))}</a>`);
  };
  const out = text
    .replaceAll(HELD, "")
    .replace(/`([^`]+)`/g, (_, code: string) => hold(`<code>${esc(code)}</code>`))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => link(label, href) ?? (o.links === "app" && /^https?:/i.test(href) ? `${label} (${href})` : label))
    .replace(/https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?'"]/g, (url) => link(url, url) ?? url);
  return esc(out)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=$|[\s).,;:!?])/g, "$1<i>$2</i>")
    .replace(new RegExp(`${HELD}(\\d+)${HELD}`, "g"), (_, n: string) => held[Number(n)] ?? "");
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function markdown(text: string, o: MarkdownOptions): Raw {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: Raw[] = [];
  const words = (s: string) => raw(inline(s, o));
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]!); i++) code.push(lines[i]!);
      i++;
      out.push(html`<div class="copy"><pre>${code.join("\n")}</pre><button type="button" class="small" data-copy>Copy</button></div>`);
    } else if (/^\s*#{1,6} /.test(line)) {
      out.push(html`<h3>${words(plainHeading(line.replace(/^\s*#+ /, "")))}</h3>`);
      i++;
    } else if (/^\s*>/.test(line)) {
      const said: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]!); i++) said.push(lines[i]!.replace(/^\s*> ?/, ""));
      out.push(html`<blockquote>${markdown(said.join("\n"), o)}</blockquote>`);
    } else if (LIST.test(line)) {
      const tag = /^\s*\d/.test(line) ? "ol" : "ul";
      const items: string[] = [];
      while (i < lines.length && LIST.test(lines[i]!)) {
        let item = lines[i++]!.replace(LIST, "").replace(/^\[[ xX]\] /, "");
        while (i < lines.length && /^\s+\S/.test(lines[i]!) && !LIST.test(lines[i]!)) item += ` ${lines[i++]!.trim()}`;
        items.push(item);
      }
      out.push(html`${raw(`<${tag}>`)}${items.map((t) => html`<li>${words(t)}</li>`)}${raw(`</${tag}>`)}`);
    } else if (/^\s*\|/.test(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]!); i++) if (!/^[\s|:-]+$/.test(lines[i]!)) rows.push(cells(lines[i]!));
      const [head, ...body] = rows;
      if (head) out.push(html`<div class="scroll"><table><tr>${head.map((c) => html`<th>${words(c)}</th>`)}</tr>${body.map((r) => html`<tr>${r.map((c) => html`<td>${words(c)}</td>`)}</tr>`)}</table></div>`);
    } else if (/^\s*(?:---+\s*)?$/.test(line)) {
      i++;
    } else {
      const said = [line.trim()];
      for (i++; i < lines.length && !OTHER.test(lines[i]!); i++) said.push(lines[i]!.trim());
      // An address on a line of its own stays on it.
      out.push(html`<p>${said.map((s, n) => html`${n ? raw(/^https?:/.test(s) || /^https?:/.test(said[n - 1]!) ? "<br>" : " ") : ""}${words(s)}`)}</p>`);
    }
  }
  return html`${out}`;
}
