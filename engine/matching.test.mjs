import test from "node:test";
import assert from "node:assert/strict";
import { scoreJob, parseSynonyms, entitlement, detectMode, dedupeKey } from "./matching.mjs";

const now = new Date("2026-12-04T12:00:00Z");
const settings = { min_score: 55, freshness_days: 30, synonyms: "machine learning engineer = ml engineer, applied scientist\nai product manager = product manager" };
const job = (title, extra = {}) => ({ title, company: "Acme", location: "London, UK", first_seen: "2026-12-01", url: "https://x/" + title, ...extra });

test("exact title match scores high", () => {
  const r = scoreJob(job("Senior Machine Learning Engineer"), { titles: ["machine learning engineer"] }, settings, now);
  assert.ok(r && r.score >= 72);
});

test("synonym match works for any profession", () => {
  const r = scoreJob(job("Applied Scientist"), { titles: ["machine learning engineer"] }, settings, now);
  assert.ok(r && r.score >= 60 && r.why.includes("via"));
  const nurse = scoreJob(job("Registered Nurse, ICU"), { titles: ["registered nurse"] }, settings, now);
  assert.ok(nurse, "non-tech roles match too");
});

test("unrelated titles do not match", () => {
  assert.equal(scoreJob(job("Accountant"), { titles: ["machine learning engineer"] }, settings, now), null);
});

test("exclude words and remote-only filter", () => {
  assert.equal(scoreJob(job("ML Engineer, Security"), { titles: ["ml engineer"], exclude_words: ["security"] }, settings, now), null);
  assert.equal(scoreJob(job("ML Engineer"), { titles: ["ml engineer"], remote_only: true }, settings, now), null);
  assert.ok(scoreJob(job("ML Engineer (Remote)"), { titles: ["ml engineer"], remote_only: true }, settings, now));
});

test("freshness window drops old jobs", () => {
  assert.equal(scoreJob(job("ML Engineer", { first_seen: "2026-10-01" }), { titles: ["ml engineer"] }, settings, now), null);
  assert.ok(scoreJob(job("ML Engineer", { first_seen: "2026-10-01" }), { titles: ["ml engineer"] }, { ...settings, freshness_days: 90 }, now));
});

test("location and seniority adjust the score", () => {
  const base = scoreJob(job("Machine Learning Engineer"), { titles: ["machine learning engineer"] }, settings, now).score;
  const there = scoreJob(job("Senior Machine Learning Engineer"), { titles: ["machine learning engineer"], locations: ["London"], seniority: "senior" }, settings, now).score;
  assert.ok(there > base);
});

test("jobs outside the chosen places stay, marked to go after the rest", () => {
  const picks = { titles: ["marketing manager"], locations: ["London"] };
  const inside = scoreJob(job("Marketing Manager"), picks, settings, now);
  const away = scoreJob(job("Senior Marketing Manager", { location: "Remote - US" }), picks, settings, now);
  assert.equal(inside.outside, false);
  assert.equal(away.outside, true);
  assert.match(away.why, /outside your places/);
  const remoteWanted = scoreJob(job("Marketing Manager", { location: "Remote - US" }), { ...picks, remote_only: true }, settings, now);
  assert.equal(remoteWanted.outside, false);
  assert.equal(scoreJob(job("Marketing Manager", { location: "Berlin" }), { titles: ["marketing manager"] }, settings, now).outside, false);
});

test("synonym parsing and mode detection", () => {
  assert.deepEqual(parseSynonyms("a = b, c\nbad line")["a"], ["b", "c"]);
  assert.equal(detectMode({ title: "Engineer", location: "Remote, EU" }), "remote");
  assert.equal(detectMode({ title: "Engineer", location: "London" }), "unknown", "silence is not on-site");
  assert.equal(detectMode({ title: "Engineer", location: "London", content: "This is a hybrid role with 3 days a week in the office." }), "hybrid");
  assert.equal(detectMode({ title: "Engineer", location: "Berlin", content: "We are a remote-first team." }), "remote");
  assert.equal(detectMode({ title: "Engineer", location: "Paris", content: "This is an on-site role in Paris." }), "onsite");
});

test("duplicate postings share one key", () => {
  assert.equal(dedupeKey({ title: "Product Marketing Manager", company: "Linear", location: "London" }),
    dedupeKey({ title: "Product  Marketing Manager ", company: "linear", location: "London" }));
});

test("entitlement follows admin settings", () => {
  const profile = { created_at: "2026-12-01T00:00:00Z" };
  const s = { trial_enabled: true, trial_card_required: false, trial_days: 7, free_tier_enabled: true, free_tier_daily_matches: 3 };
  assert.equal(entitlement(profile, null, s, now).level, "full");
  assert.equal(entitlement({ created_at: "2026-11-01T00:00:00Z" }, null, s, now).level, "free");
  assert.equal(entitlement({ created_at: "2026-11-01T00:00:00Z" }, null, { ...s, free_tier_enabled: false }, now).level, "none");
  assert.equal(entitlement(profile, { status: "active" }, { ...s, trial_enabled: false }, now).level, "full");
});

test("admin accounts get full access with no plan; nobody else does", () => {
  const off = { trial_enabled: false, free_tier_enabled: false };
  const old = { created_at: "2026-01-01T00:00:00Z" };
  assert.equal(entitlement(old, null, off, now, { admin: true }).level, "full");
  assert.equal(entitlement(old, null, off, now).level, "none");
  assert.equal(entitlement(old, null, off, now, { admin: "true" }).level, "none", "only a real true counts");
  assert.equal(entitlement(old, null, { ...off, free_tier_enabled: true }, now, { admin: false }).level, "free");
});

// Fix 1 and Fix 3 (Sudo's matching spec). Picks are rebuilt from the Dec 8 email's "picks:" line;
// the live profile rows were not readable from here, so these fixtures are an approximation.
const dec8 = { titles: ["Marketing", "ASO", "Mobile Games", "AI Marketing", "GEO", "AEO"], remote_only: true };
const dec8Settings = { min_score: 60, freshness_days: 30, synonyms: "" };
const dec8Now = new Date("2026-12-08T12:00:00Z");
const dec8Job = (title, location) => ({ title, company: "Test Co", location, first_seen: "2026-12-08", content: "" });

test("Dec 8 regression: Databricks (Geo) and QA Automation drop out, marketing roles stay", () => {
  assert.equal(scoreJob(dec8Job("Solutions Architect - Digital Native Business (Geo)", "Remote limited to CT / MA / NY / PA"), dec8, dec8Settings, dec8Now), null);
  assert.equal(scoreJob(dec8Job("QA Automation Engineer, Mobile Games (Freelance)", "Fully Remote"), dec8, dec8Settings, dec8Now), null);
  assert.ok(scoreJob(dec8Job("Director, Americas Field Marketing", "Remote-NAMER"), dec8, dec8Settings, dec8Now));
  assert.ok(scoreJob(dec8Job("Startup Marketing", "Remote: United States"), dec8, dec8Settings, dec8Now));
  assert.ok(scoreJob(dec8Job("Saudi Creative Strategist", "Abu Dhabi, Dubai, Remote"), dec8, dec8Settings, dec8Now));
});

test("Dec 8 regression: the scores are not all the same", () => {
  const jobs = [
    dec8Job("Director, Americas Field Marketing", "Remote-NAMER"),
    dec8Job("Startup Marketing", "Remote: United States"),
    dec8Job("Saudi Creative Strategist", "Abu Dhabi, Dubai, Remote"),
    dec8Job("Solutions Architect - Digital Native Business (Geo)", "Remote"),
    dec8Job("QA Automation Engineer, Mobile Games (Freelance)", "Fully Remote")
  ];
  const scores = jobs.map(j => scoreJob(j, dec8, dec8Settings, dec8Now)).filter(Boolean).map(r => r.score);
  assert.equal(scores.length, 3, "only the three marketing roles survive");
  assert.ok(new Set(scores).size >= 2, `scores should differ, got ${scores}`);
  assert.ok(Math.max(...scores) - Math.min(...scores) >= 15, `scores should spread, got ${scores}`);
});

test("scores use the whole range and are whole numbers", () => {
  const picks = { titles: ["marketing manager"], remote_only: false, seniority: "senior", locations: ["London"], include_words: ["aso"] };
  const strong = scoreJob(job("Senior Marketing Manager", { location: "London", content: "ASO experience" }), picks, { min_score: 60, freshness_days: 30 }, now);
  const weak = scoreJob(job("Marketing Manager", { location: "London", first_seen: "2026-11-25" }), picks, { min_score: 60, freshness_days: 90 }, now);
  assert.ok(strong.score > weak.score + 10, `strong ${strong.score} vs weak ${weak.score}`);
  assert.ok(Number.isInteger(strong.score) && strong.score <= 99 && weak.score >= 60);
});

test("a partial title match alone falls below the 60 cutoff", () => {
  assert.equal(scoreJob(job("Machine Learning Scientist", { location: "London", first_seen: "2026-11-25" }),
    { titles: ["machine learning engineer"] }, { min_score: 60, freshness_days: 90 }, now), null);
});

test("acronyms need marketing context", () => {
  const geo = { titles: ["GEO"] };
  const s = { min_score: 60, freshness_days: 30 };
  assert.equal(scoreJob(job("Solutions Architect (Geo)"), geo, s, now), null, "a (Geo) region label is not the skill");
  assert.equal(scoreJob(job("Engineer, Geo Platform"), geo, s, now), null, "no marketing word, no match");
  assert.ok(scoreJob(job("Generative Engine Optimization Lead"), geo, s, now), "spelled-out phrase counts");
  assert.ok(scoreJob(job("GEO Strategist"), geo, s, now), "acronym plus marketing word counts");
  assert.equal(scoreJob(job("AI Engineer"), { titles: ["AI"] }, s, now), null, "AI alone does not match engineering");
  assert.ok(scoreJob(job("AI Marketing Lead"), { titles: ["AI"] }, s, now));
});

test("industry picks boost a marketing job but never qualify one alone", () => {
  const s = { min_score: 60, freshness_days: 30 };
  assert.equal(scoreJob(job("QA Automation Engineer, Mobile Games"), { titles: ["Mobile Games"] }, s, now), null);
  const plain = scoreJob(job("Growth Marketing Manager"), { titles: ["Marketing", "Mobile Games"] }, s, now);
  const games = scoreJob(job("Growth Marketing Manager, Mobile Games"), { titles: ["Marketing", "Mobile Games"] }, s, now);
  assert.ok(games.score > plain.score);
  assert.match(games.why, /Mobile Games industry/);
});

test("for marketing picks, engineering titles are dropped unless the title is marketing too", () => {
  const s = { min_score: 60, freshness_days: 30 };
  assert.ok(scoreJob(job("Data Scientist, Marketing Analytics"), { titles: ["marketing"] }, s, now), "a marketing word keeps it");
  assert.equal(scoreJob(job("Data Scientist"), { titles: ["marketing"] }, s, now), null);
  assert.ok(scoreJob(job("Marketing Engineer"), { titles: ["marketing"] }, s, now));
  assert.ok(scoreJob(job("Software Engineer"), { titles: ["software engineer"] }, s, now), "engineering picks keep engineering titles");
});

test("region labels in brackets do not count as the pick", () => {
  assert.equal(scoreJob(job("Account Executive (EMEA)"), { titles: ["EMEA"] }, { min_score: 60, freshness_days: 30 }, now), null);
  assert.ok(scoreJob(job("Marketing Analyst (EMEA)"), { titles: ["marketing analyst"] }, { min_score: 60, freshness_days: 30 }, now));
});

test("reasons are one plain sentence a reader can follow", () => {
  const r = scoreJob({ title: "Startup Marketing", company: "Acme", location: "Remote", first_seen: "2026-12-08", content: "" },
    { titles: ["Marketing"], remote_only: true }, { min_score: 60, freshness_days: 30 }, dec8Now);
  assert.equal(r.why, 'Matches "Marketing" in the title, remote role, posted today.');
  const synonym = scoreJob(job("Applied Scientist"), { titles: ["machine learning engineer"] }, settings, now);
  assert.equal(synonym.why, 'Matches "machine learning engineer" in the title, via "applied scientist", posted 3 days ago.');
});

// Fix 4: region-aware remote. A remote job that names a region is only shown to people inside it.
test("a remote job limited to another region is not shown", () => {
  const s = { min_score: 60, freshness_days: 30 };
  const picks = { titles: ["marketing"], remote_only: true, country: "JO" };
  const at = loc => scoreJob(job("Marketing Manager", { location: loc, first_seen: "2026-12-08" }), picks, s, dec8Now);
  assert.equal(at("Remote-NAMER"), null, "North America only");
  assert.equal(at("Remote: United States"), null, "US only");
  assert.equal(at("Remote limited to CT / MA / NY / PA"), null, "named US states");
  assert.equal(at("Remote - Europe"), null, "Europe only");
  assert.ok(at("Fully Remote"), "no region named");
  assert.ok(at("Remote - Worldwide"), "worldwide");
  assert.ok(at("Remote - EMEA"), "EMEA includes Jordan");
});

test("a US or Canadian user sees their own remote roles", () => {
  const s = { min_score: 60, freshness_days: 30 };
  const us = { titles: ["marketing"], remote_only: true, country: "US" };
  const ca = { titles: ["marketing"], remote_only: true, country: "CA" };
  const at = (picks, loc) => scoreJob(job("Marketing Manager", { location: loc, first_seen: "2026-12-08" }), picks, s, dec8Now);
  assert.ok(at(us, "Remote-NAMER"));
  assert.ok(at(us, "Remote limited to CT / MA / NY / PA"));
  assert.equal(at(us, "Remote - EMEA"), null);
  assert.ok(at(ca, "Remote-NAMER"));
  assert.equal(at(ca, "Remote: United States"), null);
});

test("with no country set, nothing is filtered out by region", () => {
  const s = { min_score: 60, freshness_days: 30 };
  assert.ok(scoreJob(job("Marketing Manager", { location: "Remote-NAMER", first_seen: "2026-12-08" }), { titles: ["marketing"], remote_only: true }, s, dec8Now));
});
