import test from "node:test";
import assert from "node:assert/strict";
import { pickOfTheDay, picksByNiche, dayStats, ammanDay, NICHES } from "./daily.mjs";

const now = new Date("2026-12-08T09:00:00Z");
const ago = h => new Date(now - h * 3600e3).toISOString();
const J = (url, title, company, mode, hours) => ({ url, title, company, location: "Somewhere", mode, first_seen: ago(hours), open: true });

test("three picks, one per company, remote first", () => {
  const jobs = [J("a", "Product Manager", "Acme", "onsite", 2), J("b", "Senior Product Manager", "Acme", "remote", 3),
    J("c", "Designer", "Globex", "hybrid", 5), J("d", "Engineer", "Initech", "remote", 6), J("e", "Analyst", "Hooli", "onsite", 4)];
  const p = pickOfTheDay(jobs, { day: "2026-12-08", now });
  assert.equal(p.length, 3);
  assert.deepEqual(new Set(p.map(x => x.company)).size, 3);
  assert.equal(p[0].url, "b");          // remote + senior wins
  assert.equal(p[1].url, "d");          // remote
  assert.equal(p[2].url, "c");          // hybrid beats onsite
  assert.match(p[0].why, /^Remote, senior role, posted in the last day$/);
});

test("skips internships and closed jobs, widens to the week when needed", () => {
  const jobs = [J("a", "Marketing Intern", "Acme", "remote", 2), { ...J("b", "PM", "Globex", "remote", 2), open: false },
    J("c", "PM", "Initech", "remote", 2), J("d", "Designer", "Hooli", "hybrid", 60), J("e", "Engineer", "Stark", "onsite", 100)];
  const p = pickOfTheDay(jobs, { day: "2026-12-08", now });
  assert.deepEqual(p.map(x => x.url), ["c", "d", "e"]);
  assert.match(p[1].why, /posted this week/);
});

test("same day gives the same picks; stats count", () => {
  const jobs = Array.from({ length: 20 }, (_, i) => J("u" + i, "Role " + i, "Co" + i, "remote", 2));
  assert.deepEqual(pickOfTheDay(jobs, { day: "2026-12-08", now }), pickOfTheDay([...jobs].reverse(), { day: "2026-12-08", now }));
  assert.deepEqual(dayStats([...jobs, J("x", "Old", "Co1", "remote", 200)], now), { open_jobs: 21, companies: 20, new_today: 20 });
  assert.equal(ammanDay(new Date("2026-12-07T22:30:00Z")), "2026-12-08");
});

test("three picks per niche, in niche order", () => {
  const jobs = [J("g1", "Game Designer", "King", "remote", 2), J("g2", "UA Manager", "Rovio", "hybrid", 3), J("g3", "Producer", "Supercell", "onsite", 4), J("g4", "Artist", "Zynga", "onsite", 5),
    J("a1", "ML Engineer", "OpenAI", "remote", 2), J("x1", "Chef", "Unknown Co", "remote", 1)];
  const industry = { King: "Mobile games", Rovio: "Mobile games", Supercell: "Mobile games", Zynga: "Mobile games", OpenAI: "AI" };
  const p = picksByNiche(jobs, industry, { day: "2026-12-08", now });
  assert.deepEqual(p.map(x => x.niche), ["Mobile games", "Mobile games", "Mobile games", "AI"]);
  assert.equal(p[0].url, "g1");
  assert.ok(!p.some(x => x.url === "x1"), "companies without a niche are left out");
  assert.equal(NICHES.length, 4);
});
