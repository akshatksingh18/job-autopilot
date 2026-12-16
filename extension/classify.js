// Job Autopilot form filler: pure decisions about form fields, shared by the content script and
// the Node tests. It reads label text only; nothing here touches the page.
"use strict";

(() => {
  const norm = (s) =>
    String(s ?? "")
      .toLowerCase()
      .replace(/[\u2019']/g, "'")
      .replace(/[^a-z0-9'+ ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  // Voluntary self-identification and legal attestations are always left to the person.
  const NEVER = [
    /\bgender\b/, /\bsex\b/, /\bpronoun/, /\brace\b/, /\bethnic/, /\bhispanic\b/, /\blatin[oax]\b/, /\bveteran\b/,
    /\bdisabilit/, /\bsexual orientation\b/, /\btransgender\b/, /\bdate of birth\b/, /\bbirth ?date\b/, /\bage\b/,
    /\bsocial security\b/, /\bssn\b/, /\bsignature\b/, /\bi (certify|attest|acknowledge|agree)\b/, /\bconsent\b/, /\bprivacy\b/,
    /\bcaptcha\b/, /\bpassword\b/,
  ];

  const RULES = [
    ["preferredName", [/\bpreferred (first )?name\b/, /\bnickname\b/, /\bgoes by\b/]],
    ["firstName", [/\bfirst name\b/, /\bgiven name\b/, /\bforename\b/]],
    ["lastName", [/\blast name\b/, /\bfamily name\b/, /\bsurname\b/]],
    ["fullName", [/^(full |legal )?name\b/, /\byour name\b/, /\bfull name\b/, /\blegal name\b/]],
    ["email", [/\be ?mail\b/]],
    ["phone", [/\bphone\b/, /\bmobile\b/, /\btelephone\b/, /\bcell\b/]],
    ["linkedin", [/\blinked ?in\b/]],
    ["github", [/\bgit ?hub\b/]],
    ["website", [/\bwebsite\b/, /\bportfolio\b/, /\bpersonal (site|url|page)\b/, /\bblog\b/]],
    // Asked before "authorised" because sponsorship questions often mention authorisation too.
    ["sponsorship", [/\bsponsor/, /\bvisa\b.*\b(require|need)/, /\b(require|need)\b.*\bvisa\b/, /\bh ?1 ?b\b/]],
    ["authorized", [/\b(legally )?(authori[sz]ed|eligible|permitted)\b.*\bwork\b/, /\bwork authori[sz]ation\b/, /\bright to work\b/]],
    // Anchored, so "City and country" stays a location and "country of citizenship" is left alone.
    ["country", [/^(current )?country( of (current )?residence)?( required)?$/, /^(what|which) country (do|are) you (currently )?(live|reside|based|located)\b/, /^country (where|in which) you (currently )?(live|reside|are based)$/]],
    ["school", [/^(most recent )?(school|university|college)( or university)?( name)?( required)?$/]],
    ["degree", [/^(highest )?degree( obtained| earned| level)?( required)?$/, /^highest level of education( completed)?$/]],
    ["major", [/^(discipline|major|field of study)( required)?$/]],
    ["currentCompany", [/^(current|most recent) (company|employer)( name)?( required)?$/]],
    ["currentTitle", [/^(current|most recent) (job )?(title|position|role)( required)?$/]],
    ["location", [/\b(current )?location\b/, /\bcity\b/, /\bwhere (are you|do you) (based|live|located)\b/, /\baddress\b/]],
  ];

  /** What a field asks for: a contact key, "sponsorship", "authorized", "skip" (never filled), or null (try the answers). */
  function classifyField(label, hints) {
    const text = norm(label);
    const hint = norm(hints ?? "");
    if (!text && !hint) return null;
    if (NEVER.some((re) => re.test(text))) return "skip";
    if (/\b(resume|cv|cover letter)\b/.test(text) && /\b(upload|attach|file)\b/.test(text + " " + hint)) return "skip";
    for (const [key, res] of RULES) if (res.some((re) => re.test(text))) return key;
    // Labels like "Name" fall through to autocomplete and name/id hints.
    if (/\bgiven name\b|\bfirst ?name\b|\bfname\b/.test(hint)) return "firstName";
    if (/\bfamily name\b|\blast ?name\b|\blname\b/.test(hint)) return "lastName";
    if (/\bemail\b/.test(hint)) return "email";
    if (/\btel\b|\bphone\b/.test(hint)) return "phone";
    if (/^name$/.test(text) || /^name$/.test(hint)) return "fullName";
    return null;
  }

  /** The value for a classified field, or undefined when the profile does not say. */
  function valueFor(key, pack) {
    const c = pack.contact ?? {};
    switch (key) {
      case "fullName":
        return [c.firstName, c.lastName].filter(Boolean).join(" ") || undefined;
      case "preferredName":
        return c.preferredName || undefined;
      case "sponsorship":
        return pack.workAuth ? (pack.workAuth.needsSponsorship ? "Yes" : "No") : undefined;
      case "authorized":
        return pack.workAuth && pack.workAuth.authorizedToWork !== null ? (pack.workAuth.authorizedToWork ? "Yes" : "No") : undefined;
      default:
        return c[key] || undefined;
    }
  }

  /** Index of the option that answers yes or no (or equals the value); -1 when none clearly does. */
  function chooseOption(options, value) {
    const want = norm(value);
    const texts = options.map(norm);
    const exact = texts.indexOf(want);
    if (exact >= 0) return exact;
    if (want === "yes" || want === "no") {
      const hits = texts.map((t, i) => (new RegExp(`^${want}\\b`).test(t) ? i : -1)).filter((i) => i >= 0);
      return hits.length === 1 ? hits[0] : -1;
    }
    const starts = texts.map((t, i) => (t && t.startsWith(want) ? i : -1)).filter((i) => i >= 0);
    return starts.length === 1 ? starts[0] : -1;
  }

  const US_NAMES = ["united states", "united states of america", "usa", "us", "u s", "u s a"];

  /** Like chooseOption for a country list: other spellings of the US, and names followed by a dialling code. */
  function chooseCountry(options, value) {
    const want = norm(value);
    const names = US_NAMES.includes(want) ? US_NAMES : [want];
    const texts = options.map((o) => norm(o).replace(/ \+[0-9 ]+$/, ""));
    for (const name of names) {
      const i = texts.indexOf(name);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** The text to type into a location search box: the city, before the first comma. */
  const locationQuery = (value) => String(value ?? "").split(",")[0].trim();

  const US_STATES = (
    "al:alabama ak:alaska az:arizona ar:arkansas ca:california co:colorado ct:connecticut de:delaware dc:district of columbia " +
    "fl:florida ga:georgia hi:hawaii id:idaho il:illinois in:indiana ia:iowa ks:kansas ky:kentucky la:louisiana me:maine " +
    "md:maryland ma:massachusetts mi:michigan mn:minnesota ms:mississippi mo:missouri mt:montana ne:nebraska nv:nevada " +
    "nh:new hampshire nj:new jersey nm:new mexico ny:new york nc:north carolina nd:north dakota oh:ohio ok:oklahoma " +
    "or:oregon pa:pennsylvania ri:rhode island sc:south carolina sd:south dakota tn:tennessee tx:texas ut:utah vt:vermont " +
    "va:virginia wa:washington wv:west virginia wi:wisconsin wy:wyoming"
  )
    .split(/ (?=[a-z]{2}:)/)
    .map((pair) => pair.split(":"));

  /** The full state name for "TX" or "Texas"; undefined for anything else. */
  const usState = (s) => US_STATES.find(([short, full]) => s === short || s === full)?.[1];

  /**
   * Index of the suggestion for a location like "Austin, TX": the options whose first part is the
   * same city, preferring one that also holds the rest of the value; -1 when no option has the city,
   * or when the value names a US state and the city is only offered in other states.
   */
  function chooseLocation(options, value) {
    const city = norm(locationQuery(value));
    if (!city) return -1;
    const parts = options.map((o) => String(o ?? "").split(",").map(norm));
    const same = parts.map((p, i) => (p[0] === city ? i : -1)).filter((i) => i >= 0);
    if (!same.length) return -1;
    const state = usState(norm(String(value).split(",")[1] ?? ""));
    if (state) {
      // The part after the city is the state or region; a later part may repeat the name.
      const inState = same.find((i) => parts[i].slice(1).some((p) => usState(p) === state));
      if (inState !== undefined) return inState;
      return same.some((i) => parts[i].slice(1).some((p) => usState(p))) ? -1 : same[0];
    }
    const rest = norm(String(value).split(",").slice(1).join(" ")).split(" ").filter(Boolean);
    const full = same.find((i) => rest.length && rest.every((t) => parts[i].slice(1).some((p) => p.split(" ").includes(t))));
    return full ?? same[0];
  }

  const STOP = new Set("a an and are as at be by can do does for from have how i if in is it me of on or our please the this to us we what when where which who why will with would you your".split(" "));
  const tokens = (s) => norm(s).split(" ").filter((t) => t.length > 1 && !STOP.has(t));

  /** The best stored answer for a question label: equal text, or most of the label's words shared. */
  function matchAnswer(label, answers) {
    const want = norm(label).replace(/\s*\*$/, "");
    const lt = new Set(tokens(label));
    if (!want || !lt.size) return undefined;
    let best;
    let bestScore = 0;
    for (const a of answers ?? []) {
      if (norm(a.question) === want) return a;
      const qt = new Set(tokens(a.question));
      let shared = 0;
      for (const t of qt) if (lt.has(t)) shared++;
      const score = shared / Math.max(lt.size, qt.size);
      if (shared >= 2 && score >= 0.6 && score > bestScore) {
        best = a;
        bestScore = score;
      }
    }
    return best;
  }

  globalThis.JapFill = { norm, classifyField, valueFor, chooseOption, chooseCountry, chooseLocation, locationQuery, matchAnswer };
})();
