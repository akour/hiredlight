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
