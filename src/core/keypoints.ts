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
  /\b(?:what|how) (?:you(?:['’]?ll| will)?|will you) (?:be )?(?:do|doing|own|build|work|working|deliver|achieve|contribute|make)\b|\bresponsibilit|\bday[- ]to[- ]day\b|\bin this role\b|\byou(?:['’]?ll| will) do\b|\baccountabilities\b|\byour (?:role|impact|mission|work|tasks|job)\b|\bkey (?:duties|tasks|activities)\b|\bduties\b|\bimpact you\b|^(?:as an? .{3,60}, )?you will$|\bwhat (?:the|this) (?:role|job) (?:involves|looks like)\b|\bexample (?:projects|initiatives)\b|\bmake an impact\b/i;
const ASKS =
  /\brequirements?\b|\bqualifications?\b|\bwhat you(?:['’]?ll| will)? (?:need|bring|have|should)\b|\bwhat we(?:['’]?re| are)? (?:look|need|expect|seek)|\bwho (?:you are|we(?:['’]?re| are) looking)\b|\babout you\b|\byou (?:may|might|could|will|['’]?ll)? ?(?:be a (?:good|great|strong) fit|thrive)\b|\byou should apply\b|\bmust[- ]haves?\b|\byou have\b|\bskills\b|\byour (?:profile|background|experience|skills)\b|\bwhat makes you\b|\bideally\b|\bwe(?:['’]d| would) love\b|\bexperience(?: required| needed)?$/i;
const EXTRA = /\bprefer|\bnice[- ]to[- ]have|\bbonus\b|\ba plus\b|\bplus points\b|\bstand out\b|\badditional\b|\bdesired\b|\boptional\b/i;
const OTHER =
  /^about\b|^our\b|\bnot\b|\bbenefits?\b|\bperks?\b|\bwhat we offer\b|\bwe offer\b|\bwhy (?:join|us|work)\b|\babout (?:us|the company|the team)\b|\bcompensation\b|\bsalary\b|\bprivacy\b|\bequal\b|\bdiversity\b|\binterview\b|\bhow to apply\b|\blocation\b|\bin it for you\b|\binclusion\b|\baccommodation/i;

/** A line that names the list below it. */
function heading(line: string, next: string | undefined): string | undefined {
  if (BULLET.test(line)) return undefined;
  const t = line.replace(/[*_#]+/g, " ").replace(/^[^\p{L}\d]+/u, "").trim();
  if (!t || t.length > 90 || /[.!?;,]$/.test(t)) return undefined;
  // A longer line counts only when it leads into a list.
  if (t.length > 60 && !(t.endsWith(":") && next !== undefined && BULLET.test(next))) return undefined;
  return t.replace(/[:\s]+$/, "");
}

function trim(line: string): string {
  const t = line.replace(BULLET, "").replace(/\s+/g, " ").trim();
  if (t.length <= LONGEST) return t;
  const cut = t.slice(0, LONGEST);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s]+$/, "")}…`;
}

export function keyPoints(text: string): KeyPoints | undefined {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const lists: Record<"work" | "asks" | "extra", { text: string; mark: boolean }[]> = { work: [], asks: [], extra: [] };
  let at: keyof typeof lists | undefined;
  /** The list is split under smaller headings of its own, as in "Reliability" or "Customers". */
  let grouped = false;
  for (const [i, line] of lines.entries()) {
    const head = heading(line, lines[i + 1]);
    if (head !== undefined) {
      const to = EXTRA.test(head) ? "extra" : ASKS.test(head) ? "asks" : WORK.test(head) ? "work" : OTHER.test(head) ? undefined : null;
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
  const said = (list: { text: string; mark: boolean }[]) => (list.filter((l) => l.mark).length > 2 ? list.filter((l) => l.mark) : list).map((l) => l.text);
  const work = said(lists.work);
  const asks = said(lists.asks.length ? lists.asks : lists.extra);
  if (!work.length && !asks.length) return undefined;
  return { work: work.slice(0, SHOWN), asks: asks.slice(0, SHOWN), moreWork: Math.max(0, work.length - SHOWN), moreAsks: Math.max(0, asks.length - SHOWN) };
}

const ROLE = /^(?:an overview of this role|(?:about|the|your) (?:the |this )?(?:role|job|position|opportunity)|(?:job|role|position) (?:description|summary|overview|purpose))$/i;

/** The text from where the posting starts on the job itself, for one without lists to take from. */
export function roleText(text: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => ROLE.test(l.replace(/[*_#:]+/g, " ").trim()));
  const rest = at < 0 ? "" : lines.slice(at + 1).join("\n").trim();
  return rest.length > 80 ? rest : text.trim();
}
