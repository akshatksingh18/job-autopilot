// What the posting says the person should have done after some months, or how it will judge success.
// The most useful thing to prepare an interview from. Computed from the stored text, never saved.

export interface SuccessGoals {
  /** The posting's heading above the list. */
  heading: string;
  /** Its points; a point that names a period keeps it ("First 30 days: …"). */
  goals: string[];
}

const SPAN = "(?:\\d{1,3}(?:\\s?[–-]\\s?\\d{1,3})?|one|two|three|six|nine|twelve)[ -]?(?:days?|weeks?|months?)";
const PERIOD = new RegExp(
  `^(?:(?:in|within|by|after|during|over)\\s+)?(?:(?:the|your)\\s+)?(?:(?:end of (?:your |the )?)?first[- ](?:${SPAN}|week|month|quarter|year)|${SPAN}|day \\d{1,3}|year (?:1|one))\\b`,
  "i",
);
const HEADING = new RegExp(
  [
    "^(?:what|how) (?:does |will )?success (?:in this role |here )?(?:looks?|will look|is measured|be measured)\\b",
    "^(?:what|how) (?:we|you)(?:['’]ll| will)? (?:be )?measured? (?:your )?success\\b",
    "^how we(?:['’]ll| will) measure success\\b",
    "^(?:first[- ]year )?success (?:measures?|metrics|indicators?|criteria|in (?:the|your) first)\\b",
    "^what you(?:['’]ll| will) (?:own|do|achieve|accomplish|deliver) in (?:your|the) first\\b",
    "^(?:in|within|by the end of) (?:your|the) first [\\w –-]{3,20}(?:,? you\\b[^.]{0,30})?:?$",
    "^your first (?:\\d|week|month|year|three|six)[\\w –-]{0,20}:?$",
    "^within (?:\\d|three|six|one)[\\w –-]{0,16},? you\\b[^.]{0,25}:$",
    "^first \\d{1,3}(?:\\s?[–-]\\s?\\d{1,3})? (?:days|months):?$",
  ].join("|"),
  "i",
);
const ITEM = /^(?:[-•*·–]|\d{1,2}[.)])\s+(.{3,})$/;
const LONE_MARK = /^(?:[-•*·–]|\d{1,2}[.)])$/;
/** A heading of the next part of the posting. */
const NEXT = /^(?:about|who you|what you(?:['’]ll| will)? (?:bring|need|have)|what we|why|requirements?|qualifications?|benefits?|compensation|you (?:have|are|might|may|bring)|our |the |nice to|preferred|bonus|skills|experience|location|perks|apply)\b/i;

const MOST = 6;
const tidy = (s: string) => {
  const one = s.replace(/\s+/g, " ").replace(/[\s;,]+$/, "").trim();
  return one.length > 240 ? `${one.slice(0, one.lastIndexOf(" ", 237)).trimEnd()}…` : one;
};
/** "WHAT SUCCESS LOOKS LIKE" is easier to read as a sentence. */
const sentenceCase = (s: string) => (s === s.toUpperCase() ? s[0]! + s.slice(1).toLowerCase() : s);
const isPeriod = (s: string) => s.length < 60 && PERIOD.test(s) && !/[.!?]$/.test(s);

export function findSuccess(description: string): SuccessGoals | undefined {
  const lines = description.split("\n").map((l) => l.replace(/\u00a0/g, " ").trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const heading = lines[i]!.replace(/^[^\p{L}\d]+/u, "");
    if (heading.length > 90 || ITEM.test(lines[i]!) || !HEADING.test(heading)) continue;
    const goals: string[] = [];
    let period = isPeriod(heading) ? "" : undefined;
    for (let k = i + 1; k < lines.length && goals.length < MOST; k++) {
      let item = ITEM.exec(lines[k]!)?.[1];
      if (!item && LONE_MARK.test(lines[k]!) && lines[k + 1]) item = lines[++k];
      const line = item ?? lines[k]!;
      // A period on its own line heads the points after it.
      if (!item && isPeriod(line)) {
        period = sentenceCase(line.replace(/[:,]?(?:\s+you\b.*)?:?$/i, "").trim());
        continue;
      }
      // A line that only introduces the list.
      if (!item && /:$/.test(line)) continue;
      if (!item && (NEXT.test(line) || line.length < 40)) break;
      // One paragraph is enough when there is no list.
      if (!item && goals.length && !period) break;
      goals.push(tidy(period ? `${period}: ${line}` : line));
    }
    if (goals.length > 1 || (goals[0]?.length ?? 0) > 80) return { heading: sentenceCase(heading.replace(/[:\s]+$/, "")), goals };
  }
  return undefined;
}
