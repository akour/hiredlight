import test from "node:test";
import assert from "node:assert/strict";
import { buildEmail } from "./email.mjs";

const profile = { name: "Jordan Lee", titles: ["marketing"], remote_only: true, locations: [], email_hour: 8, timezone: "UTC" };
const row = (title, why, score = 80) => ({ job_url: `https://x/${title}`, score, why, outside: false, jobs: { title, company: "Acme", location: "Remote" } });
const args = { profile, cap: 10, siteUrl: "https://sort3d.space", unsubUrl: "https://sort3d.space/unsubscribe.html?u=1&t=2" };

test("every shown job carries its reason line, in the HTML and the plain text", () => {
  const why = 'Matches "Marketing" in the title, remote role, posted today.';
  const { html, text } = buildEmail({ ...args, pending: [row("Startup Marketing", why), row("Growth Lead", "Marketing role in the title, remote role.")] });
  assert.ok(html.includes("in the title, remote role, posted today."), "reason in HTML");
  assert.ok(text.includes(why), "reason in text");
  assert.ok(text.includes("Marketing role in the title, remote role."), "second reason in text");
});

test("a match with no reason gets no email slot", () => {
  const r = buildEmail({ ...args, pending: [row("Startup Marketing", ""), row("Growth Lead", "Matches \"Marketing\" in the title.")] });
  assert.match(r.subject, /^1 new job for you today$/);
  assert.ok(!r.text.includes("Startup Marketing"));
});

test("the greeting follows the real send hour: 12:00-17:59 afternoon, 18:00 onwards evening", () => {
  const first = sendHour => buildEmail({ ...args, pending: [row("Startup Marketing", "Matches \"Marketing\" in the title.")], sendHour }).text.split("\n")[0];
  assert.equal(first(7), "Good morning, Jordan");
  assert.equal(first(11), "Good morning, Jordan");
  assert.equal(first(12), "Good afternoon, Jordan");
  assert.equal(first(17), "Good afternoon, Jordan");
  assert.equal(first(18), "Good evening, Jordan");
  assert.equal(first(23), "Good evening, Jordan");
});

test("without a send hour the greeting falls back to the chosen email time", () => {
  const r = buildEmail({ ...args, profile: { ...profile, email_hour: 15 }, pending: [row("Startup Marketing", "Matches \"Marketing\" in the title.")] });
  assert.equal(r.text.split("\n")[0], "Good afternoon, Jordan");
});

test("each match gets a good-match and a not-a-match link when feedback links are given", () => {
  const feedbackLink = (job, vote) => `https://x.supabase.co/functions/v1/feedback?v=${vote}&j=${encodeURIComponent(job)}`;
  const { html, text } = buildEmail({ ...args, feedbackLink, pending: [row("Growth Lead", "Marketing role in the title, remote role.")] });
  assert.ok(html.includes(`href="${feedbackLink("https://x/Growth Lead", 1).replace(/&/g, "&amp;")}"`), "good-match link in HTML");
  assert.ok(html.includes("Not a match"), "not-a-match link in HTML");
  assert.ok(text.includes("Good match: https://x.supabase.co/functions/v1/feedback?v=1"), "good-match link in text");
});

test("no feedback links when none are given (older callers)", () => {
  const { html, text } = buildEmail({ ...args, pending: [row("Growth Lead", "Marketing role in the title, remote role.")] });
  assert.ok(!html.includes("Good match"));
  assert.ok(!text.includes("Not a match"));
});

test("no new matches still gets a short email that says so", () => {
  const r = buildEmail({ ...args, pending: [] });
  assert.equal(r.subject, "No new jobs for you today");
  assert.ok(r.text.includes("No new jobs matched your picks today. Sorted will look again tomorrow."));
  assert.ok(r.html.includes("Open Sorted") && r.html.includes("Change email time"), "still links to the site and the email time");
});
