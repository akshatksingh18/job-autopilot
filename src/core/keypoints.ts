// The part of a posting worth reading first: what the work is and what is asked for, taken from the
// posting's own headed lists. Company introductions, benefits and legal text are left out. The words are
// the posting's; nothing is summarised, and a posting without such headings gives nothing.

export interface KeyPoints {
  /** What you would do, and what they ask for: the first lines of each list. */
  work: string[];
  asks: string[];
  /** How many more lines each list has. */
  moreWork: number;
  moreAsks: number;
}

const SHOWN = 4;
const LONGEST = 220;

const BULLET = /^\s*(?:[-*•▪●◦‣·–—]|\d{1,2}[.)])\s+/;
const WORK =
  /\b(?:what|how) (?:you(?:['’]?ll| will)?|will you) (?:be )?(?:do|doing|own|build|work|working|deliver|achieve|contribute|make|responsible)\b|\bresponsibilit|\bday[- ]to[- ]day\b|\bin this role\b|\byou(?:['’]?ll| will) do\b|\baccountabilities\b|\byour (?:role|impact|mission|work|tasks|job)\b|\bkey (?:duties|tasks|activities)\b|\bduties\b|\bimpact you\b|\byou will$|\bwhat will i be doing\b|\b(?:the|this) (?:role|job) (?:involves|entails|looks like)\b|\b(?:example|representative) (?:projects|initiatives)\b|\bprojects .{0,30}may include$|^about the work$|\bareas of ownership\b|\bmake an impact\b/i;
const ASKS =
  /\brequirements?\b|\bqualifications?\b|\bwhat you(?:['’]?ll| will)? (?:need|bring|have|should)\b|\bwhat we(?:['’]?re| are)? (?:look|need|expect|seek)|\bwho (?:you are|we(?:['’]?re| are) looking)\b|\babout you\b|\byou(?:['’]?ll| may| might| could| will)? (?:be an? (?:good |great |strong )?fit|thrive)\b|\bideal candidate\b|\bexperience we need\b|^you are$|\byou should apply\b|\bmust[- ]haves?\b|\byou have\b|\bskills\b|\byour (?:profile|background|experience|skills)\b|\bwhat makes you\b|\bideally\b|\bwe(?:['’]d| would) love\b|\bexperience(?: required| needed)?$/i;
const EXTRA = /\bprefer|\bnice[- ]to[- ]have|\bbonus\b|\ba plus\b|\bplus points\b|\bstand out\b|\badditional\b|\bdesired\b|\boptional\b/i;
const OTHER =
  /^about\b|^our\b|\bnot\b|\bbenefits?\b|\bperks?\b|\bwhat we offer\b|\bwe offer\b|\bwhy (?:join|us|work)\b|\babout (?:us|the company|the team)\b|\bcompensation\b|\bsalary\b|\bprivacy\b|\bequal\b|\bdiversity\b|\binterview\b|\bhow to apply\b|\blocation\b|\bin it for you\b|\binclusion\b|\baccommodation/i;

/** Lists of conditions rather than skills, whatever else their heading says. */
const NEVER = /^(?:physical|travel|working|work environment|education|leadership|legal|itar)\b.{0,40}\b(?:requirements?|demands|conditions|qualifications)\b|^(?:minimum|preferred) (?:education|leadership|years)\b|^direct (?:manager|reports)\b/i;

/** Headings over the introduction to the job; its own list, or else its first lines, stand in for a missing list of work. */
const ROLE = /^(?:an overview of this role|(?:about|the|your) (?:the |this )?(?:role|job|position|opportunity)|(?:job|role|position) (?:description|summary|overview|purpose))$/i;

/** Said by every employer, so it tells nothing about this job. Visa wording has its own place on the page. */
const EVERYWHERE =
  /^(?:none|n\/a|no additional\b.*)\W*$|^\W*tags:|\b(?:eighteen|18) years (?:of age|old|or older)\b|\blegally (?:permitted|authori[sz]ed)\b|\bauthori[sz]ed to work\b|\bequal opportunity\b|\bbackground (?:check|screening)\b|\b(?:sitting|seated|sedentary)\b|\blift\b.{0,40}\b(?:pounds|lbs|articles)\b/i;

/** A line that names the list below it. */
function heading(line: string, next: string | undefined): string | undefined {
  if (BULLET.test(line)) return undefined;
  const t = line.replace(/[*_#]+/g, " ").replace(/^[^\p{L}\d]+/u, "").trim();
  // A short question can be a heading: "What will I be doing?", "Why us?"
  if (!t || t.length > 90 || /[.!;,]$/.test(t) || (t.endsWith("?") && !/^(?:what|who|why)\b.{0,45}$/i.test(t))) return undefined;
  // A longer line counts only when it leads into a list.
  if (t.length > 60 && !(t.endsWith(":") && next !== undefined && BULLET.test(next))) return undefined;
  return t.replace(/[:?…\s]+$/, "");
}

function trim(line: string): string {
  const t = line.replace(BULLET, "").replace(/\s+/g, " ").trim();
  if (t.length <= LONGEST) return t;
  const cut = t.slice(0, LONGEST);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s]+$/, "")}…`;
}

export function keyPoints(text: string): KeyPoints | undefined {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const lists: Record<"work" | "asks" | "fit" | "extra" | "role", { text: string; mark: boolean }[]> = { work: [], asks: [], fit: [], extra: [], role: [] };
  let at: keyof typeof lists | undefined;
  /** The list is split under smaller headings of its own, as in "Reliability" or "Customers". */
  let grouped = false;
  for (const [i, line] of lines.entries()) {
    const head = heading(line, lines[i + 1]);
    if (head !== undefined) {
      const to = NEVER.test(head) ? undefined : ROLE.test(head) && !/^job description$/i.test(head) ? "role" : EXTRA.test(head) ? "extra" : /\b(?:requirement|qualification)/i.test(head) ? "asks" : ASKS.test(head) ? "fit" : WORK.test(head) ? "work" : OTHER.test(head) ? undefined : null;
      if (to !== null) {
        at = to;
        grouped = false;
        continue;
      }
      const leads = BULLET.test(lines[i + 1] ?? "");
      if (at && leads && (grouped || !lists[at].length || line.endsWith(":"))) grouped = true;
      // A list written without marks reads as short lines, each long enough to say something.
      else if (at && !leads && head.length >= 25) lists[at].push({ text: trim(line), mark: BULLET.test(line) });
      else at = undefined;
      continue;
    }
    if (at && (BULLET.test(line) || line.length >= 25)) lists[at].push({ text: trim(line), mark: BULLET.test(line) });
  }
  // An opening paragraph gives way to the list below it.
  const said = (list: { text: string; mark: boolean }[]) =>
    (list.filter((l) => l.mark).length > 2 ? list.filter((l) => l.mark) : list).map((l) => l.text).filter((t) => !EVERYWHERE.test(t));
  // Stated requirements come before a list of who would suit; what is only preferred stands in for both.
  const must = said([...lists.asks, ...lists.fit]);
  const asks = must.length ? must : said(lists.extra);
  let work = said(lists.work);
  // With no list of work, the introduction's own list, or its first paragraph.
  if (!work.length) work = lists.role.some((l) => l.mark) ? lists.role.filter((l) => l.mark).map((l) => l.text) : said(lists.role).filter((t) => !t.endsWith(":")).slice(0, asks.length ? 1 : 0);
  if (!work.length && !asks.length) return undefined;
  return { work: work.slice(0, SHOWN), asks: asks.slice(0, SHOWN), moreWork: Math.max(0, work.length - SHOWN), moreAsks: Math.max(0, asks.length - SHOWN) };
}

/** The text from where the posting starts on the job itself, for one without lists to take from. */
export function roleText(text: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => ROLE.test(l.replace(/[*_#:]+/g, " ").trim()));
  const rest = at < 0 ? "" : lines.slice(at + 1).join("\n").trim();
  return rest.length > 80 ? rest : text.trim();
}
