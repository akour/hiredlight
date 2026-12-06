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

export function ageInDays(firstSeen, now = new Date()) {
  return Math.floor((now - new Date(firstSeen)) / 86400000);
}

/**
 * Score one job for one person's picks. Returns null when it is not a match.
 * picks: { titles[], locations[], remote_only, seniority, include_words[], exclude_words[] }
 * settings: { min_score, freshness_days, synonyms }
 */
export function scoreJob(job, picks, settings, now = new Date()) {
  const titles = picks.titles || [];
  if (!titles.length) return null;
  if ((picks.exclude_words || []).some(w => hasTerm(job.title, w) || hasTerm(job.company, w))) return null;
  const mode = job.mode || detectMode(job);
  if (picks.remote_only && mode !== "remote") return null;
  if (job.first_seen && ageInDays(job.first_seen, now) > Number(settings.freshness_days ?? 30)) return null;

  const synonyms = typeof settings.synonyms === "string" ? parseSynonyms(settings.synonyms) : (settings.synonyms || {});
  let score = 0;
  const why = [];
  for (const title of titles) {
    if (hasTerm(job.title, title)) { score = Math.max(score, 72); why[0] = `title matches "${title}"`; continue; }
    const alt = (synonyms[normalize(title).trim()] || []).find(word => hasTerm(job.title, word));
    if (alt && score < 60) { score = 60; why[0] = `title matches "${title}" (via "${alt}")`; }
  }
  if (!score) return null;

  if (picks.seniority) {
    if ((SENIORITY[picks.seniority] || []).some(w => hasTerm(job.title, w))) { score += 12; why.push(`${picks.seniority} level`); }
    else score -= 6;
  }
  // Chosen places come first: a job in one of them (or remote, when remote is wanted) is "inside";
  // anything else stays a match but is marked outside, and lists and emails put it after every inside job.
  const locations = (picks.locations || []).filter(Boolean);
  let outside = false;
  if (locations.length) {
    const place = locations.find(l => hasTerm(job.location, l));
    if (place) { score += 10; why.push(`in ${place}`); }
    else if (picks.remote_only && mode === "remote") { score += 10; why.push("remote"); }
    else { outside = true; why.push("outside your places"); }
  } else if (mode === "remote") { score += 6; why.push("remote"); }

  const mentioned = (picks.include_words || []).filter(w => hasTerm(`${job.title} ${job.content || ""}`, w));
  if (mentioned.length) { score += Math.min(16, 8 * mentioned.length); why.push(`mentions ${mentioned.join(", ")}`); }
  if (job.first_seen && ageInDays(job.first_seen, now) <= 3) { score += 6; why.push("new"); }

  score = Math.max(0, Math.min(99, score));
  if (score < Number(settings.min_score ?? 55)) return null;
  return { score, why: why.join("; "), mode, outside };
}

/** Who gets what: paid, app trial, free tier or nothing. */
export function entitlement(profile, subscription, settings, now = new Date()) {
  if (subscription && ["active", "on_trial", "past_due"].includes(subscription.status)) return { level: "full" };
  const trialDays = Number(settings.trial_days ?? 0);
  if (settings.trial_enabled && !settings.trial_card_required && trialDays > 0) {
    const ends = new Date(new Date(profile.created_at).getTime() + trialDays * 86400000);
    if (ends > now) return { level: "full", trial_ends: ends.toISOString() };
  }
  if (settings.free_tier_enabled) return { level: "free", cap: Number(settings.free_tier_daily_matches ?? 3) };
  return { level: "none" };
}
