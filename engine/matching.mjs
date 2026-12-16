// Rule-based matching (no AI). Generalized from Habibi Jobs' profile-scoring:
// nothing here is tied to one profession. Synonyms come from admin settings.

export const normalize = value => " " + String(value ?? "")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}&+#]+/gu, " ")
  .trim() + " ";

export const hasTerm = (text, term) => {
  const needle = normalize(term).trim();
  return Boolean(needle) && normalize(text).includes(" " + needle + " ");
};

const SENIORITY = {
  entry: ["intern", "internship", "junior", "entry", "graduate", "trainee", "early career"],
  mid: ["mid", "intermediate", "associate"],
  senior: ["senior", "sr", "staff"],
  lead: ["lead", "manager", "head", "principal"],
  director: ["director", "vp", "vice president", "chief", "head"]
};

// "title = word, word" lines -> { title: [words] }
export function parseSynonyms(text) {
  const map = {};
  for (const line of String(text || "").split("\n")) {
    const [key, words] = line.split("=");
    if (!key || !words) continue;
    map[normalize(key).trim()] = words.split(",").map(w => w.trim()).filter(Boolean);
  }
  return map;
}

// Work mode from the title and location first, then from clear phrases in the description;
// a job that says nothing is "unknown" (shown as "Not stated"), never assumed to be on-site.
export function detectMode(job) {
  const head = `${job.title} ${job.location}`;
  if (hasTerm(head, "remote") || hasTerm(head, "anywhere") || hasTerm(head, "work from home")) return "remote";
  if (hasTerm(head, "hybrid")) return "hybrid";
  if (hasTerm(head, "on-site") || hasTerm(head, "onsite") || hasTerm(head, "in office") || hasTerm(head, "in-office")) return "onsite";
  const body = String(job.content || "").slice(0, 3000);
  if (/\b(fully remote|100% remote|remote[- ]first|remote position|remote role|this (role|position) is remote|work from anywhere)\b/i.test(body)) return "remote";
  if (/\b(hybrid (role|position|work|model|schedule)|\d days? (a|per) week in (the )?office)\b/i.test(body)) return "hybrid";
  if (/\b(on-?site (role|position)|in-office|office-based|this role is based in our)\b/i.test(body)) return "onsite";
  return "unknown";
}

// Some employers post the same job under several links: one per title, company and place.
export function dedupeKey(job) {
  return `${normalize(job.title)}|${normalize(job.company)}|${normalize(job.location)}`;
}

// Region-aware remote (Fix 4). A remote job that names a region ("Remote-NAMER", "Remote: United States",
// "Remote limited to CT / MA / NY / PA", "Remote - EMEA") is only shown to people in that region.
// "Remote", "Fully remote" and "Worldwide" are open to everyone. Unknown country: nothing is filtered.
const WORLDWIDE = /\b(worldwide|world wide|global|anywhere|international|any location|any country)\b/i;
const REGION_TOKENS = {
  us: /\b(us|usa|u s|united states)\b/i,
  namer: /\bnamer\b|north america/i,
  americas: /\bamericas?\b/i,
  canada: /\bcanada\b/i,
  latam: /\blatam\b|latin america|south america/i,
  emea: /\bemea\b/i,
  mena: /\bmena\b|middle east|north africa/i,
  europe: /\beurope\b|\beu\b|european union/i,
  uk: /\buk\b|united kingdom|great britain/i,
  apac: /\bapac\b|asia|pacific|\banz\b|australia/i
};
const US_STATE_CODES = new Set(["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC"]);
// Which region tags a person in each country is inside.
const COUNTRY_REGIONS = {
  US: ["us", "namer", "americas"], CA: ["canada", "namer", "americas"], MX: ["namer", "americas", "latam"],
  BR: ["latam", "americas"], AR: ["latam", "americas"],
  GB: ["uk", "europe", "emea"], IE: ["europe", "uk", "emea"],
  DE: ["europe", "emea"], FR: ["europe", "emea"], NL: ["europe", "emea"], BE: ["europe", "emea"], ES: ["europe", "emea"],
  IT: ["europe", "emea"], PT: ["europe", "emea"], SE: ["europe", "emea"], NO: ["europe", "emea"], DK: ["europe", "emea"],
  FI: ["europe", "emea"], PL: ["europe", "emea"], AT: ["europe", "emea"], CH: ["europe", "emea"], CZ: ["europe", "emea"],
  RO: ["europe", "emea"], GR: ["europe", "emea"], UA: ["europe", "emea"], TR: ["europe", "emea", "mena"],
  JO: ["emea", "mena"], SA: ["emea", "mena"], AE: ["emea", "mena"], EG: ["emea", "mena"], LB: ["emea", "mena"],
  MA: ["emea", "mena"], DZ: ["emea", "mena"], TN: ["emea", "mena"], IQ: ["emea", "mena"], KW: ["emea", "mena"],
  QA: ["emea", "mena"], BH: ["emea", "mena"], OM: ["emea", "mena"], PS: ["emea", "mena"],
  ZA: ["emea"], NG: ["emea"], KE: ["emea"], GH: ["emea"],
  IN: ["apac"], PK: ["apac"], BD: ["apac"], LK: ["apac"], NP: ["apac"],
  SG: ["apac"], MY: ["apac"], ID: ["apac"], PH: ["apac"], TH: ["apac"], VN: ["apac"],
  JP: ["apac"], KR: ["apac"], CN: ["apac"], HK: ["apac"], TW: ["apac"], AU: ["apac"], NZ: ["apac"]
};

/** Can someone in `country` apply to this remote job, given the region the posting names? */
export function remoteOpenTo(location, country) {
  if (!country) return true;
  const loc = String(location ?? "");
  if (WORLDWIDE.test(loc)) return true;
  const tokens = Object.keys(REGION_TOKENS).filter(key => REGION_TOKENS[key].test(loc));
  if (/\b(limited to|only)\b/i.test(loc) && loc.split(/[^A-Za-z]+/).some(w => US_STATE_CODES.has(w))) tokens.push("us");
  if (!tokens.length) return true; // a remote job that names no region is open
  const ours = COUNTRY_REGIONS[String(country).toUpperCase()] || [];
  return tokens.some(t => ours.includes(t));
}

/** Does a remote job's location limit it to certain countries or regions ("Remote - US", "Remote, EMEA")? */
export function remoteLimited(location) {
  const loc = String(location ?? "");
  if (WORLDWIDE.test(loc)) return false;
  if (/\b(limited to|only)\b/i.test(loc) && loc.split(/[^A-Za-z]+/).some(w => US_STATE_CODES.has(w))) return true;
  return Object.keys(REGION_TOKENS).some(key => REGION_TOKENS[key].test(loc));
}

// Hybrid and on-site jobs count when they are where the person lives (Ahmed, Dec 12). A job is in a country when
// its location names the country, a common short name for it, or one of its bigger cities; US locations also
// count when a part ends in a state code ("Austin, TX").
const COUNTRY_ALIASES = {
  US: ["usa", "us", "new york", "san francisco", "seattle", "los angeles", "boston", "austin", "chicago"],
  GB: ["uk", "england", "scotland", "wales", "london", "manchester", "edinburgh", "bristol", "cambridge", "oxford"],
  AE: ["uae", "dubai", "abu dhabi", "sharjah"],
  SA: ["saudi", "ksa", "riyadh", "jeddah", "dammam", "khobar"],
  JO: ["amman", "irbid", "aqaba"],
  EG: ["cairo", "alexandria"], QA: ["doha"], BH: ["manama"], OM: ["muscat"], LB: ["beirut"],
  TR: ["türkiye", "istanbul", "ankara"], DE: ["berlin", "munich", "hamburg", "frankfurt", "cologne"], FR: ["paris", "lyon"],
  NL: ["amsterdam", "rotterdam"], ES: ["madrid", "barcelona"], IE: ["dublin"], PL: ["warsaw", "krakow"],
  CA: ["toronto", "vancouver", "montreal"],
  IN: ["bengaluru", "bangalore", "mumbai", "delhi", "hyderabad", "pune", "gurgaon", "gurugram", "noida", "chennai"],
  AU: ["sydney", "melbourne"]
};
export const countryName = code => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(String(code).toUpperCase()) || String(code); } catch { return String(code); }
};

// Locations that say nothing about where the job is ("Location not stated") count as no location.
const NO_PLACE = /^\s*(location )?(not stated|not specified|unspecified|n\/?a|tbd|tba|multiple locations|various( locations)?)\s*$/i;
export const placeStated = location => !!String(location ?? "").trim() && !NO_PLACE.test(String(location));

// The near region for each country: the narrow region a person could move or commute within, used to keep
// hybrid and on-site jobs close to home (Ahmed, Dec 16: looser than country-only, but no jobs across the world).
const NEAR_TAGS = ["mena", "europe", "namer", "latam"];
export function nearRegion(country) {
  const tags = COUNTRY_REGIONS[String(country ?? "").toUpperCase()] || [];
  const tag = NEAR_TAGS.find(t => tags.includes(t)) || tags[0];
  if (!tag) return [];
  return Object.keys(COUNTRY_REGIONS).filter(code => COUNTRY_REGIONS[code].includes(tag));
}
/** The country code (other than the person's own) in their near region that a job's location names, or null. */
export function jobNearCountry(location, country) {
  if (!country || !placeStated(location)) return null;
  const own = String(country).toUpperCase();
  return nearRegion(own).find(code => code !== own && jobInCountry(location, code)) || null;
}

/** Is this job's location in the given country (ISO code such as "JO")? */
export function jobInCountry(location, country) {
  if (!country || !location) return false;
  const code = String(country).toUpperCase();
  const name = countryName(code);
  const names = [...(name && name !== code ? [name] : []), ...(COUNTRY_ALIASES[code] || [])];
  if (names.some(n => hasTerm(location, n))) return true;
  return code === "US" && String(location).split(/[;|]/).some(part => {
    const m = /,\s*([A-Z]{2})\b/.exec(part);
    return !!m && US_STATE_CODES.has(m[1]);
  });
}

// Days since Sorted first saw a job. Never below 0: a run fixes its clock when it starts, and jobs it saves
// later in the same run get a slightly later first_seen, which once showed up as "posted -1 days ago".
export function ageInDays(firstSeen, now = new Date()) {
  return Math.max(0, Math.floor((now - new Date(firstSeen)) / 86400000));
}

// Words that mark a title as marketing-family. They give acronyms their context and decide
// whether engineering titles are kept for someone who picked marketing roles.
const MARKETING_WORDS = ["marketing", "growth", "acquisition", "aso", "geo", "aeo", "seo", "ppc", "ua", "brand", "branding",
  "content", "creative", "strategist", "campaign", "campaigns", "advertising", "performance", "partnerships", "monetization", "monetisation"];
const MARKETING_ACRONYMS = ["geo", "aeo", "aso", "seo", "ppc", "ua"];
// Short picks that are acronyms. Each one needs marketing context in the title or description
// (or its spelled-out phrase) before it counts, so "GEO" never matches "(Geo)" as a region.
const ACRONYM_PHRASES = {
  geo: ["generative engine optimization", "generative engine optimisation"],
  aeo: ["answer engine optimization", "answer engine optimisation"],
  aso: ["app store optimization", "app store optimisation"],
  seo: ["search engine optimization", "search engine optimisation"],
  ppc: ["pay per click"],
  ua: ["user acquisition"],
  ai: ["artificial intelligence"]
};
// Role phrases in the marketing family, which count even without the word "marketing".
const MARKETING_ROLE_FAMILY = ["creative strategist", "content strategist", "campaign manager", "user acquisition", "brand manager", "growth manager", "partnerships manager"];
// Industry picks describe a sector, not a job: they can boost a matching job, never qualify one alone.
const INDUSTRY_PICKS = ["mobile games", "mobile game", "games", "gaming", "saas", "fintech", "ecommerce", "e commerce", "crypto", "healthcare"];
// Other kinds of work that often carry a marketing word in the title ("Data Scientist, Growth Marketing",
// "Marketing Engineer, GTM", "Talent Acquisition Partner"). The role is the job itself, not the team it sits in,
// so for marketing picks a title in one of these families is dropped even when it also says marketing,
// unless the person picked that kind of work too. Same families as the role pages (engine/roles.mjs).
const OTHER_FAMILIES = {
  building: ["engineer", "engineers", "engineering", "developer", "developers", "architect", "qa", "sdet", "devops", "sre", "programmer",
    "scientist", "data science", "designer"],
  hiring: ["talent acquisition", "recruiter", "recruiting", "recruitment", "sourcer"],
  sales: ["sales", "account executive", "account manager"],
  finance: ["finance", "accountant", "accounting", "compensation"],
  legal: ["legal", "counsel", "paralegal"],
  product: ["product manager", "product management", "product owner"],
  making: ["artist", "animator", "animation", "illustrator", "video editor", "videographer", "motion graphics"]
};
const familiesIn = text => Object.keys(OTHER_FAMILIES).filter(f => OTHER_FAMILIES[f].some(w => hasTerm(text, w)));
// A region label such as "(Geo)" in a title says where the role sits, not what it is about.
const REGION_LABEL = /\((geo|emea|apac|namer|americas|europe|latam|anz|uk|usa|us)\)/gi;

const cleanTitle = title => String(title ?? "").replace(REGION_LABEL, " ");

// Title focus (flat-score fix, Dec 12). A pick that is most of the title ("Head of Marketing") is a closer
// match than one word in a long title ("Sr. Partner Marketing Manager, AWS & AI Partners"). Level words,
// small words and places don't count as part of the role, so "Head of Marketing, Korea" is all marketing.
const LEVEL_WORDS = ["senior", "sr", "junior", "jr", "lead", "leader", "head", "principal", "staff", "associate", "director",
  "vp", "vice", "president", "chief", "manager", "mgr", "specialist", "coordinator", "intern", "contract", "freelance", "temporary"];
const SMALL_WORDS = ["of", "the", "and", "&", "for", "to", "in", "at", "a", "an", "with", "on", "i", "ii", "iii", "iv"];
const PLACE_WORDS = ["emea", "apac", "apj", "anz", "uki", "dach", "namer", "amer", "americas", "latam", "lata", "gcr", "mena", "mea",
  "cee", "sea", "eu", "us", "usa", "uk", "uae", "ksa", "nordics", "benelux", "korea", "remote", "hybrid", "onsite", "global", "worldwide"];
const COUNTRY_WORDS = (() => {
  const words = new Set();
  try {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    const A = 65;
    for (let i = 0; i < 26; i++) for (let k = 0; k < 26; k++) {
      const code = String.fromCharCode(A + i, A + k);
      let name; try { name = names.of(code); } catch { continue; }
      if (!name || name === code) continue;
      const w = normalize(name).trim().split(" ");
      if (w.length === 1) words.add(w[0]);
    }
  } catch { /* no Intl data: places still count as words, which only lowers focus a little */ }
  return words;
})();
const SKIP_WORDS = new Set([...LEVEL_WORDS, ...SMALL_WORDS, ...PLACE_WORDS]);
const roleWords = text => normalize(text).trim().split(" ").filter(w => w && !SKIP_WORDS.has(w) && !COUNTRY_WORDS.has(w));

/** Share of the title's role words that the matched words cover, 0-1. */
export function titleFocus(title, matched) {
  const role = roleWords(title);
  if (!role.length) return 1;
  const want = new Set(roleWords(matched));
  const hits = role.filter(w => want.has(w)).length || 1;
  return Math.min(1, hits / role.length);
}
const pickKey = pick => normalize(pick).trim();
const isIndustry = pick => INDUSTRY_PICKS.includes(pickKey(pick));
const isMarketingPick = pick => pickKey(pick).split(" ").some(word => MARKETING_WORDS.includes(word));

// How strongly one pick matches a title, or null. The base depends on how it matched, and the rest on how
// much of the title the pick is (title focus): exact phrase 60-74, acronym with context 58-70,
// synonym 54-66, partly 40.
function titleStrength(title, pick, synonyms) {
  const p = pickKey(pick);
  if (!p) return null;
  if (ACRONYM_PHRASES[p]) {
    // An acronym counts when the title has it (or its spelled-out phrase) plus marketing context:
    // the phrase itself, an uppercase marketing acronym such as "ASO", or another marketing word.
    const phrase = ACRONYM_PHRASES[p].some(ph => hasTerm(title, ph));
    if (!phrase && !hasTerm(title, p)) return null;
    const uppercase = new RegExp(`(^|[^A-Za-z])${p.toUpperCase()}($|[^A-Za-z])`).test(title);
    const context = phrase || (uppercase && MARKETING_ACRONYMS.includes(p)) || MARKETING_WORDS.some(w => w !== p && hasTerm(title, w));
    const said = phrase ? ACRONYM_PHRASES[p].find(ph => hasTerm(title, ph)) : p;
    return context ? { points: Math.max(58, 54 + Math.round(16 * titleFocus(title, said))), how: `Matches "${pick}" in the title` } : null;
  }
  if (hasTerm(title, p)) return { points: Math.max(60, 56 + Math.round(18 * titleFocus(title, p))), how: `Matches "${pick}" in the title` };
  const alt = (synonyms[p] || []).find(word => hasTerm(title, word));
  if (alt) return { points: Math.max(54, 50 + Math.round(16 * titleFocus(title, alt))), how: `Matches "${pick}" in the title, via "${alt}"` };
  const words = p.split(" ");
  if (words.length >= 2) {
    const hits = words.filter(word => hasTerm(title, word)).length;
    if (hits >= 2 && hits >= Math.ceil(words.length * 0.6)) return { points: 40, how: `Partly matches "${pick}" in the title` };
  }
  return null;
}

/**
 * Score one job for one person's picks. Returns null when it is not a match.
 * picks: { titles[], locations[], remote_only, seniority, include_words[], exclude_words[] }
 * settings: { min_score, freshness_days, synonyms }
 * The score is built from parts, so jobs spread across 0-99 instead of clustering on one value:
 * title strength (60-74 exact, 58-70 acronym with context, 54-66 synonym, 50 marketing role family, 40 partly,
 * the higher end when the pick is most of the title), then level, place, extra words and freshness
 * (8 today, 6 yesterday, 4 within 3 days, 2 within a week) add or take away points.
 */
export function scoreJob(job, picks, settings, now = new Date()) {
  const titles = picks.titles || [];
  if (!titles.length) return null;
  if ((picks.exclude_words || []).some(w => hasTerm(job.title, w) || hasTerm(job.company, w))) return null;
  const mode = job.mode || detectMode(job);
  if (picks.remote_only && mode !== "remote") return null;
  // Fix 4: a remote job limited to other regions (say, US-only for someone in Jordan) is not a match.
  if (mode === "remote" && !remoteOpenTo(job.location, picks.country)) return null;
  // Four kinds of job, none ranked above another (Ahmed, Dec 12): fully remote, remote for some countries (only when
  // the person's country is one of them, above), hybrid, and on-site. Looser since Dec 16 (Ahmed): with no places
  // chosen and a country set, hybrid and on-site jobs in the person's country come first, jobs in nearby countries
  // (same region, say the Gulf for someone in Jordan) are kept but listed after them, and jobs further away are
  // left out. A job whose location says nothing stays, since nothing says it's elsewhere.
  const places = (picks.locations || []).filter(Boolean);
  const home = mode !== "remote" && !!picks.country && jobInCountry(job.location, picks.country);
  const near = mode !== "remote" && !home && !places.length && !picks.remote_only ? jobNearCountry(job.location, picks.country) : null;
  if (!picks.remote_only && !places.length && picks.country && mode !== "remote" && placeStated(job.location) && !home && !near) return null;
  if (job.first_seen && ageInDays(job.first_seen, now) > Number(settings.freshness_days ?? 30)) return null;

  const synonyms = typeof settings.synonyms === "string" ? parseSynonyms(settings.synonyms) : (settings.synonyms || {});
  const title = cleanTitle(job.title);
  const marketingPicks = titles.some(isMarketingPick);

  // Role family: for marketing picks, a title in another family of work (building, hiring, sales, finance,
  // legal, product management, art and video) is dropped, even with a marketing word in it, unless a pick
  // is in that family too.
  if (marketingPicks) {
    const picked = new Set(titles.filter(p => !isIndustry(p)).flatMap(familiesIn));
    if (familiesIn(title).some(f => !picked.has(f))) return null;
  }

  let best = null;
  const consider = hit => { if (hit && (!best || hit.points > best.points)) best = hit; };
  for (const pick of titles) if (!isIndustry(pick)) consider(titleStrength(title, pick, synonyms));
  if (marketingPicks && MARKETING_ROLE_FAMILY.some(ph => hasTerm(title, ph))) consider({ points: 50, how: "Marketing role in the title" });
  if (!best) return null;

  let score = best.points;
  const why = [best.how];
  const industry = titles.find(p => isIndustry(p) && hasTerm(title, p));
  if (industry) { score += 8; why.push(`${industry} industry`); }
  // Everything in `why` joins into one plain sentence for the email and the list, e.g.
  // Matches "Marketing" in the title, remote role, posted today.

  if (picks.seniority) {
    if ((SENIORITY[picks.seniority] || []).some(w => hasTerm(job.title, w))) { score += 10; why.push(`${picks.seniority} level`); }
    else score -= 5;
  }
  // Chosen places come first: a job in one of them (or remote, when remote is wanted) is "inside";
  // anything else stays a match but is marked outside, and lists and emails put it after every inside job.
  const locations = (picks.locations || []).filter(Boolean);
  let outside = false;
  if (locations.length) {
    const place = locations.find(l => hasTerm(job.location, l));
    if (place) { score += 10; why.push(`in ${place}`); }
    else if (picks.remote_only && mode === "remote") { score += 10; why.push("remote role"); }
    else { score -= 10; outside = true; why.push("outside your places"); }
  } else if (mode === "remote") {
    score += 6;
    why.push(!remoteLimited(job.location) ? "fully remote" : picks.country ? `remote, open to ${countryName(picks.country)}` : "remote for some countries");
  } else if (home) { score += 6; why.push(`${mode === "hybrid" ? "hybrid" : mode === "onsite" ? "on-site" : "based"} in ${countryName(picks.country)}`); }
  else if (near) { outside = true; why.push(`${mode === "hybrid" ? "hybrid" : mode === "onsite" ? "on-site" : "based"} in ${countryName(near)}, near you`); }

  const mentioned = (picks.include_words || []).filter(w => hasTerm(`${title} ${job.content || ""}`, w));
  if (mentioned.length) { score += Math.min(15, 5 * mentioned.length); why.push(`mentions ${mentioned.join(", ")}`); }
  if (job.first_seen) {
    const age = ageInDays(job.first_seen, now);
    if (age <= 7) {
      score += age === 0 ? 8 : age === 1 ? 6 : age <= 3 ? 4 : 2;
      why.push(age === 0 ? "posted today" : age === 1 ? "posted yesterday" : age <= 3 ? `posted ${age} days ago` : "posted this week");
    }
  }

  score = Math.max(0, Math.min(99, Math.round(score)));
  if (score < Number(settings.min_score ?? 60)) return null;
  const sentence = why.join(", ");
  return { score, why: sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".", mode, outside };
}

/** Who gets what: admin, paid, app trial, free tier or nothing.
 * admin is true only for accounts in the admins table, which the website can't write to (Ahmed, Dec 12:
 * admin accounts get full access with no plan, so he can test). */
export function entitlement(profile, subscription, settings, now = new Date(), { admin = false } = {}) {
  if (admin === true) return { level: "full", admin: true };
  if (subscription && ["active", "on_trial", "past_due"].includes(subscription.status)) return { level: "full" };
  const trialDays = Number(settings.trial_days ?? 0);
  if (settings.trial_enabled && !settings.trial_card_required && trialDays > 0) {
    const ends = new Date(new Date(profile.created_at).getTime() + trialDays * 86400000);
    if (ends > now) return { level: "full", trial_ends: ends.toISOString() };
  }
  if (settings.free_tier_enabled) return { level: "free", cap: Number(settings.free_tier_daily_matches ?? 3) };
  return { level: "none" };
}
