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

  // Permission to work, where a wrong "Yes" is a false statement: read one question at a time, and
  // left to the person unless it plainly asks one of three things.
  const PERMIT = /\bsponsor|\bvisas?\b|\bh ?1 ?b\b|\bwork (authori[sz]ation|permit)\b|\bright to work\b|\b(authori[sz]ed|authori[sz]ation|eligible|permitted)\b.*\b(work|employment)\b/;
  const SPONSORED = /\bsponsor|\bvisas?\b|\bh ?1 ?b\b/;
  const NEEDS = /\b(require[sd]?|requiring|need(s|ed|ing)?|seek(ing)?)\b/;
  const WITHOUT = /\bwithout\b.*\b(sponsor|visa|h ?1 ?b)|\bnot (now )?(or in the future )?(require|need)|\b(don't|doesn't|won't|wouldn't) (now )?(or in the future )?(require|need)|\bno need\b/;

  /** "sponsorship" (do you need it), "unsponsored" (can you work without it), "authorized" (may you work today) or null. */
  function permitKind(question) {
    const t = norm(question);
    // Asks for words ("what is the basis of..."), or only after another answer.
    if (/^(what|which|when|who|how|why|describe|explain|list)\b|^if (you|yes|no|so|not)\b|^please (describe|explain|specify|list|provide|select|choose)\b/.test(t)) return null;
    if (SPONSORED.test(t)) {
      // What the employer offers, or the two opposite questions in one.
      if (/\b(we|company|employer|role|position|job)\b( \w+)? (do|does|is|are|will|can)? ?(not|unable|cannot|can't|don't|doesn't)\b/.test(t)) return null;
      if (/\b(require|need)\b.*\bor (are|can) you\b|\bneed to be\b|\bever\b/.test(t)) return null;
      if (WITHOUT.test(t)) return "unsponsored";
      return NEEDS.test(t) ? "sponsorship" : null;
    }
    // Narrower or wider than being allowed to work today.
    if (/\b(not|status|basis|type|expir\w*|proof|evidence|documents?|itar|export|facility|clearance|government|overtime|weekends?|shifts?|unrestricted|permanent(ly)?|any (us )?employer)\b/.test(t)) return null;
    return /^(are|do|have|can|i am|i have|legally|authori[sz]ed|eligible|please (confirm|indicate) (that |if |whether )?(you|i)\b)/.test(t) ? "authorized" : null;
  }

  /** The one permission question in a label that may also hold examples in brackets and notes; undefined when it is about something else. */
  function permitQuestion(label) {
    const parts = String(label ?? "")
      .replace(/\bU\.\s?S\.(\s?A\.)?/g, "US")
      // Some define the word in brackets: 'commence ("sponsor") an immigration case'.
      .replace(/\(([^)]*)\)/g, (_, inside) => (/^\W*sponsor\w*\W*$/i.test(inside) ? " sponsor " : " "))
      .split(/(?<=[.?!:])\s+/);
    if (!parts.some((p) => PERMIT.test(norm(p)))) return undefined;
    const asked = parts.filter((p) => p.trim().endsWith("?"));
    const kinds = (asked.length ? asked : parts).filter((p) => PERMIT.test(norm(p))).map(permitKind);
    return kinds.length === 1 ? kinds[0] : null;
  }

  // Details of the person applying, typed only into a short label that asks for them.
  const OWN = new Set(["preferredName", "firstName", "lastName", "fullName", "email", "phone", "linkedin", "github", "website", "location"]);
  const SOMEONE_ELSE = /\b(manager|supervisor|refer(rer|red|ral|ee|ence|ences)|emergency|recruiter|relative|spouse|colleague|employee|hiring|company|employer|school|university|college|project)\b/;
  const ANOTHER_DETAIL = /^(other|another|additional|secondary|alternat\w+)\b|\b(previous|former|maiden|pronunciation|pronounced?|phonetic|carrier|device|type|extension)\b|(?<!with |with the |including |include )\b(country|area|diall?ing) code\b/;
  const NOT_HOME = /\b(street|zip|postal|postcode|relocat\w*|willing|commute|offices?|prefer\w*|apply\w*|applied|work\w*|interested|job|role|position|birth)\b/;

  function asksOwn(key, label) {
    const text = norm(label);
    const bare = norm(String(label ?? "").replace(/\([^)]*\)/g, " "));
    if (bare.split(" ").length > 14 || SOMEONE_ELSE.test(text) || ANOTHER_DETAIL.test(bare)) return false;
    if (key !== "preferredName" && /\bif (different|other)\b/.test(text)) return false;
    // "Do you follow us on LinkedIn?" wants a yes or no; "Would you like to share your LinkedIn?" does not.
    const yesNo = /^(are|do|does|did|is|can|could|may|have|has|will|would|should|describe|explain|tell|if|please (email|call|contact|describe|explain|tell|confirm))\b/.test(bare);
    if (yesNo && !(/\b(provide|share|include|enter|add|paste)\b.*\byour\b/.test(bare) && !/\bwe\b/.test(bare))) return false;
    return key !== "location" || !NOT_HOME.test(bare);
  }

  const RULES = [
    // First, since these labels often list "LinkedIn, website..." as examples.
    ["howHeard", [
      /\b(how|where) did you (first )?hear (about|of)\b/,
      /\bhow did you (first )?come to know (about|of)\b/,
      /\b(how|where) did you (first )?(learn|find out|hear) (about|of) (us\b|(this|the|our) (job|role|position|opportunity|opening|posting|company)\b)/,
      /\bhow did you (first )?find (us\b|(this|the|our) (job|role|position|opportunity|opening|posting)\b)/,
    ]],
    // Only qualified wording: a bare "Start date" is usually a school or job history row.
    ["startDate", [
      /\b(earliest|soonest|available|desired|preferred|expected|potential|target|ideal) (possible |available )?(start|starting) date\b/,
      /\b(earliest|soonest)\b.*\b(start|starting) date\b/,
      /^when (can|could|would|will) you (be (able|available) to )?start\b/,
      /\bwhen (are|would) you (be )?(able|available) to start\b/,
      /^(what|when) is the (earliest|soonest) (date )?(that )?you (can|could|would|are able to)( be able to| want to| like to)? start\b/,
      /\b(start date availability|availability to start)\b/,
    ]],
    ["noticePeriod", [/\bnotice period\b/]],
    // Anchored to graduation wording: a bare "End date year" belongs to any school or job row.
    ["gradMonth", [/^((expected|anticipated) )?graduation month( required)?$/, /^month of (expected |anticipated )?graduation( required)?$/]],
    ["gradYear", [
      /^((expected|anticipated) )?graduation year( required)?$/,
      /^year of (expected |anticipated )?graduation( required)?$/,
      /^(what|which) year (did|will|do) you (expect(ed)? to )?graduate( required)?$/,
    ]],
    ["gradDate", [
      /^((expected|anticipated) )?(graduation date|date of graduation|graduation)( month( and |  ?)year)?( mm ?y{2,4}| y{4} ?mm| month year)?( required)?$/,
      /^when (did|will|do) you (expect(ed)? to )?graduate( month( and |  ?)year)?( required)?$/,
    ]],
    // Anchored: "years of experience with Python" is a different question.
    ["yearsExperience", [
      /^(how many )?(total )?years of (total )?(professional |full time )?(work )?experience( do you have)?( required)?$/,
      /^total (professional |work )?experience( in)? years( required)?$/,
      /^total (professional|work) experience$/,
    ]],
    ["preferredName", [/\bpreferred (first )?name\b/, /\bnickname\b/, /\bgoes by\b/]],
    ["firstName", [/\bfirst name\b/, /\bgiven name\b/, /\bforename\b/]],
    ["lastName", [/\blast name\b/, /\bfamily name\b/, /\bsurname\b/]],
    ["fullName", [/^(full |legal )?name\b/, /\byour name\b/, /\bfull name\b/, /\blegal name\b/]],
    ["email", [/\be ?mail\b/]],
    ["phone", [/\bphone\b/, /\bmobile\b/, /\btelephone\b/, /\bcell\b/]],
    ["linkedin", [/\blinked ?in\b/]],
    ["github", [/\bgit ?hub\b/]],
    ["website", [/\bwebsite\b/, /\bportfolio\b/, /\bpersonal (site|url|page)\b/, /\bblog\b/]],
    // Anchored, so "City and country" stays a location and "country of citizenship" is left alone.
    ["country", [/^(current )?country( of (current )?residence)?( required)?$/, /^(what|which) country (do|are) you (currently )?(live|reside|based|located)\b/, /^country (where|in which) you (currently )?(live|reside|are based)$/]],
    ["state", [/^(current )?(us )?state( or (province|territory|region)| of residence)?( required)?$/, /^(what|which) (us )?state (do|are) you (currently )?(live|reside|based|located)( in)?$/, /^state (where|in which) you (currently )?(live|reside|are based)$/]],
    ["school", [/^(most recent )?(school|university|college)( or university)?( name)?( required)?$/]],
    ["degree", [/^(highest )?degree( obtained| earned| level)?( required)?$/, /^highest level of education( completed)?$/]],
    ["major", [/^(discipline|major|field of study)( required)?$/]],
    ["currentCompany", [/^((what|who) is )?(your )?(current|most recent|current or most recent) (company|employer)( name)?( required)?$/]],
    ["currentTitle", [/^(what is )?(your )?(current|most recent|current or most recent) (job )?(title|position|role)( required)?$/]],
    ["location", [/\b(current )?location\b/, /\bcity\b/, /\bwhere (are you|do you) (based|live|located|reside)\b/]],
  ];

  /** What a field asks for: a contact key, a permission question (see permitKind), "skip" (never filled), or null (try the answers). */
  function classifyField(label, hints) {
    const text = norm(label);
    const hint = norm(hints ?? "");
    if (!text && !hint) return null;
    if (NEVER.some((re) => re.test(text))) return "skip";
    if (/\b(resume|cv|cover letter)\b/.test(text) && /\b(upload|attach|file)\b/.test(text + " " + hint)) return "skip";
    const permit = permitQuestion(label);
    if (permit !== undefined) return permit;
    for (const [key, res] of RULES) if (res.some((re) => re.test(text))) return OWN.has(key) && !asksOwn(key, label) ? null : key;
    // Labels like "Name" fall through to autocomplete and name/id hints.
    if (/\bgiven name\b|\bfirst ?name\b|\bfname\b/.test(hint)) return "firstName";
    if (/\bfamily name\b|\blast ?name\b|\blname\b/.test(hint)) return "lastName";
    if (/\bemail\b/.test(hint)) return "email";
    if (/\btel\b|\bphone\b/.test(hint)) return "phone";
    if (/^name$/.test(text) || /^name$/.test(hint)) return "fullName";
    return null;
  }

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  /** Month (1-12, or 0 when not said) and year of "May 2026", "2026-05" or "2026"; undefined for anything else. */
  function graduationParts(own) {
    const text = String(own ?? "").trim().toLowerCase();
    let m;
    if ((m = /^(20\d\d)-(0[1-9]|1[0-2])(-\d\d)?$/.exec(text))) return { month: +m[2], year: m[1] };
    if ((m = /^(20\d\d)$/.exec(text))) return { month: 0, year: m[1] };
    if (!(m = /^([a-z]+)\.?,? +(20\d\d)$/.exec(text))) return undefined;
    const word = m[1];
    const i = MONTHS.findIndex((name) => word.length >= 3 && name.toLowerCase().startsWith(word));
    return i < 0 ? { month: 0, year: m[2] } : { month: i + 1, year: m[2] };
  }

  /** The graduation date as the field words it: a month and year box, "MM/YYYY", or as saved. */
  function graduationValue(own, label, type) {
    const g = graduationParts(own);
    const mm = g?.month ? String(g.month).padStart(2, "0") : "";
    if (type === "month") return mm ? `${g.year}-${mm}` : undefined;
    const text = norm(label);
    if (/\bmm ?y{2,4}\b/.test(text)) return mm ? `${mm}/${g.year}` : undefined;
    if (/\by{4} ?mm\b/.test(text)) return mm ? `${g.year}-${mm}` : undefined;
    return mm ? `${MONTHS[g.month - 1]} ${g.year}` : String(own ?? "").trim() || undefined;
  }

  /** Index of the month in a list naming months in words or numbers; -1 when none does. */
  function chooseMonth(options, value) {
    const i = MONTHS.indexOf(value);
    if (i < 0) return -1;
    const full = value.toLowerCase();
    const wanted = [full, full.slice(0, 3), String(i + 1), String(i + 1).padStart(2, "0")];
    return options.findIndex((o) => wanted.includes(norm(o)));
  }

  /** A graduation date list of months and years, or of years only. */
  function chooseGraduation(options, value) {
    const exact = chooseOption(options, value);
    const g = graduationParts(value);
    if (exact >= 0 || !g) return exact;
    const texts = options.map(norm);
    if (g.month) {
      const full = MONTHS[g.month - 1].toLowerCase();
      const short = `${full.slice(0, 3)} ${g.year}`;
      const hit = texts.findIndex((t) => t === `${full} ${g.year}` || t === short);
      if (hit >= 0) return hit;
    }
    return texts.indexOf(g.year);
  }

  // Countries forms name; the profile's answers are only about the user's own.
  const COUNTRIES = [
    "canada", "united kingdom|uk", "ireland", "germany", "france", "netherlands", "spain", "italy", "portugal", "poland", "sweden",
    "switzerland", "european union|eu|europe", "india", "singapore", "japan", "korea", "australia", "new zealand", "israel", "brazil",
    "mexico", "united arab emirates|uae|dubai",
  ].map((names) => new RegExp(`\\b(${names})\\b`));

  /** Whether the question is about a named country that is not the one the user lives in. */
  const namesElsewhere = (label, home) => COUNTRIES.some((re) => re.test(norm(label)) && !re.test(norm(home)));

  function permitValue(kind, { needsSponsorship = null, authorizedToWork = null }) {
    const say = (yes) => (yes === null ? undefined : yes ? "Yes" : "No");
    if (kind === "sponsorship") return say(needsSponsorship);
    if (kind === "authorized") return say(authorizedToWork);
    return say(needsSponsorship === null ? null : needsSponsorship ? false : authorizedToWork);
  }

  /** The value for a classified field, or undefined when the profile does not say. */
  function valueFor(key, pack, label, type) {
    const c = pack.contact ?? {};
    switch (key) {
      case "fullName":
        return [c.firstName, c.lastName].filter(Boolean).join(" ") || undefined;
      case "preferredName":
        return c.preferredName || undefined;
      case "sponsorship":
      case "unsponsored":
      case "authorized":
        return namesElsewhere(label, c.country) ? undefined : permitValue(key, pack.workAuth ?? {});
      case "state":
        return stateOf(c.location);
      case "howHeard":
        return pack.heard || undefined;
      case "gradMonth":
        return MONTHS[(graduationParts(c.graduationDate)?.month ?? 0) - 1];
      case "gradYear":
        return graduationParts(c.graduationDate)?.year;
      case "gradDate":
        return graduationValue(c.graduationDate, label, type);
      case "yearsExperience":
        return typeof pack.yearsExperience === "number" ? String(pack.yearsExperience) : undefined;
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

  /** Like chooseOption for "how did you hear about us": any one careers-page or company-website option. */
  function chooseSource(options, value) {
    const exact = chooseOption(options, value);
    if (exact >= 0 || value !== "Company careers page") return exact;
    const hits = options
      .map((o, i) => [norm(o), i])
      .filter(([t]) => /\b(careers?|company|company's) (web ?)?(page|site|website)\b|^(our )?website$/.test(t) && !/\b(linked ?in|facebook|twitter|instagram|glassdoor|indeed)\b/.test(t));
    return hits.length === 1 ? hits[0][1] : -1;
  }

  /** Whether a number of years falls in an option such as "1-3 years", "5+" or "Less than 1 year". */
  function inRange(option, n) {
    const t = String(option ?? "").toLowerCase().replace(/\b(years?|yrs?)( of experience)?\b/g, " ").replace(/\s+/g, " ").trim();
    let m;
    if ((m = /^(\d+(?:\.\d+)?) ?(?:-|\u2013|\u2014|to) ?(\d+(?:\.\d+)?)$/.exec(t))) return n >= +m[1] && n <= +m[2];
    if ((m = /^(\d+(?:\.\d+)?) ?(?:\+|or more|and above)$/.exec(t))) return n >= +m[1];
    if ((m = /^(?:more than|over|greater than|>) ?(\d+(?:\.\d+)?)$/.exec(t))) return n > +m[1];
    if ((m = /^(?:less than|fewer than|under|<) ?(\d+(?:\.\d+)?)$/.exec(t))) return n < +m[1];
    return /^\d+(\.\d+)?$/.test(t) && n === +t;
  }

  /** The one range holding the years; -1 when none or two do (3 in both "1-3" and "3-5"). */
  function chooseYears(options, value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return chooseOption(options, value);
    const hits = options.map((o, i) => (inRange(o, n) ? i : -1)).filter((i) => i >= 0);
    return hits.length === 1 ? hits[0] : -1;
  }

  /** A yes or no whose option adds nothing the profile does not know, such as a visa held or citizenship. */
  const choosePermit = (kind) => (options, value) => {
    const i = chooseOption(options, value);
    const t = i < 0 ? "" : norm(options[i]);
    if (/\b(citizen\w*|permanent\w*|green card|blue card|h ?1 ?b|opt|cpt|currently|already|unrestricted)\b/.test(t)) return -1;
    if (kind === "authorized" && value === "Yes" && SPONSORED.test(t)) return -1;
    return kind === "unsponsored" && value === "No" && /\bnot\b.*\b(authori[sz]ed|eligible|permitted)\b/.test(t) ? -1 : i;
  };

  /** How to pick from a list for a classified field. */
  const pickerFor = (kind) =>
    ({ country: chooseCountry, state: chooseState, howHeard: chooseSource, yearsExperience: chooseYears, gradMonth: chooseMonth, gradDate: chooseGraduation, sponsorship: choosePermit(kind), unsponsored: choosePermit(kind), authorized: choosePermit(kind) })[kind] ?? chooseOption;

  /** Whether a date or number input would keep this text rather than silently empty itself. */
  const fitsInput = (type, value) => (type === "date" ? /^\d{4}-\d{2}-\d{2}$/.test(value) : type === "number" ? /^-?\d+(\.\d+)?$/.test(value) : type === "month" ? /^\d{4}-\d{2}$/.test(value) : true);

  /**
   * What is wrong with a field some moments after it was filled, or undefined when it kept the answer.
   * A page may tidy what was typed (a phone number gains brackets), so only a real difference counts.
   */
  function fieldTrouble(want, have, state = {}) {
    if (!have.trim()) return "the page emptied it";
    const digits = (s) => s.replace(/\D/g, "");
    const bare = (s) => norm(s).replace(/ /g, "");
    // A phone box may add or drop the country's dialling code.
    const phone = (a, b) => /^[\d\s()+.-]+$/.test(want) && digits(a).length >= 7 && digits(b).length >= 7 && (digits(a).endsWith(digits(b)) || digits(b).endsWith(digits(a)));
    if (bare(want) !== bare(have) && !phone(want, have)) return want.trim().startsWith(have.trim()) ? "the page cut it short" : "the page changed it";
    return state.invalid ? "the page marks it as not valid" : undefined;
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

  const titled = (name) => name.replace(/\b(?!of\b)[a-z]/g, (c) => c.toUpperCase());
  /** "Texas" for "Austin, TX"; undefined when the place names no US state. */
  function stateOf(location) {
    const name = usState(norm(String(location ?? "").split(",")[1] ?? ""));
    return name && titled(name);
  }

  /** The state in a list of names or two-letter codes. */
  function chooseState(options, value) {
    const want = usState(norm(value));
    return want ? options.findIndex((o) => usState(norm(o)) === want) : -1;
  }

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

  /** The value for a field: a profile fact first, then a stored answer; {skip} for fields never filled. */
  function answerFor(label, hints, pack, type) {
    const kind = classifyField(label, hints);
    if (kind === "skip") return { skip: true };
    // "Without sponsorship" is one word away from the opposite question, so only the same wording counts.
    const same = permitQuestion(label) !== undefined;
    const stored = () => (same ? (pack.answers ?? []).filter((a) => norm(a.question) === norm(label)) : [matchAnswer(label, pack.answers)])[0]?.answer;
    // An answer the user saved says more about where they heard of a job than the app can.
    const value = kind === "howHeard" ? (stored() ?? valueFor(kind, pack)) : ((kind ? valueFor(kind, pack, label, type) : undefined) ?? stored());
    return value === undefined ? {} : { value };
  }

  globalThis.JapFill = { norm, classifyField, valueFor, answerFor, chooseOption, chooseCountry, chooseSource, chooseYears, pickerFor, fitsInput, fieldTrouble, chooseLocation, locationQuery, matchAnswer };
})();
