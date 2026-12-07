(() => {
const day = 864e5, iso = d => new Date(Date.now() - d * day).toISOString();
const U = "u1";
const job = (i, title, company, loc, age, mode) => ({ url: "https://jobs.example/" + i, title, company, location: loc, mode, open: true, first_seen: iso(age) });
const J = [job(1,"Senior Product Manager, AI","Acme","Remote, Europe",0.2,"remote"), job(2,"AI Product Manager","Globex","London",0.6,"hybrid"),
  job(3,"Product Manager, Growth","Initech","Berlin",3,"onsite"), job(4,"Lead Product Manager","Umbrella","Remote",5,"remote"),
  job(5,"Product Manager","Hooli","Dubai",12,"onsite"), job(6,"Principal PM, ML","Stark","Remote",20,"remote"), job(7,"Product Owner","Wayne","Paris",45,"hybrid"),
  job(8,"Group Product Manager","Soylent","Amsterdam",2,"hybrid"), job(9,"Staff PM","Tyrell","Remote",9,"remote")];
const DB = window.__DB = {
  settings: [{ key: "free_tier_enabled", value: false }, { key: "free_tier_daily_matches", value: 5 }],
  profiles: [{ user_id: U, titles: ["product manager"], locations: ["London"], remote_only: true, seniority: "senior", alert_channel: "both" }],
  subscriptions: [{ user_id: U, status: "active" }],
  jobs: J,
  matches: J.map((j, i) => ({ user_id: U, job_url: j.url, score: 95 - i * 4, why: 'title matches "product manager"', outside: i === 2 || i === 4, created_at: iso(0), jobs: j })),
  tracking: [{ user_id: U, job_url: J[3].url, status: "applied", updated_at: iso(9), applied_at: iso(9) },
             { user_id: U, job_url: J[1].url, status: "applied", updated_at: iso(1), applied_at: iso(1) },
             { user_id: U, job_url: J[5].url, status: "saved", updated_at: iso(2), applied_at: null },
             { user_id: U, job_url: J[6].url, status: "interviewing", updated_at: iso(3), applied_at: iso(14) },
             { user_id: U, job_url: J[8].url, status: "rejected", updated_at: iso(4), applied_at: iso(20) }],
  notes: [{ user_id: U, job_url: J[3].url, body: "Spoke to Dana, the recruiter. Salary band 90-110k." }],
};
if (/[?&]resume=1/.test(location.search)) Object.assign(DB.profiles[0], { resume_path: "u1/resume.pdf", resume_name: "cv.pdf" });
window.__writes = [];
const pk = { tracking: ["user_id","job_url"], notes: ["user_id","job_url"], profiles: ["user_id"] };
function q(t) {
  const st = { t, op: "select", f: [], cols: "*" };
  const api = {
    select(c) { if (st.op === "select") st.cols = c || "*"; return api; },
    eq(k, v) { st.f.push(r => r[k] === v); st.eqs = [...(st.eqs||[]), [k, v]]; return api; },
    in(k, a) { st.f.push(r => a.includes(r[k])); return api; },
    order() { return api; }, limit() { return api; },
    single() { st.one = true; return api; }, maybeSingle() { st.one = true; return api; },
    upsert(o) { st.op = "upsert"; st.val = o; return api; },
    update(o) { st.op = "update"; st.val = o; return api; },
    delete() { st.op = "delete"; return api; },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  function run() {
    const rows = DB[t] || (DB[t] = []);
    if (window.__noMigration && (t === "notes" || (t === "tracking" && (/applied_at/.test(st.cols) || st.val?.applied_at !== undefined)))) return { data: null, error: { message: "column does not exist" } };
    if (st.op === "select") { const d = rows.filter(r => st.f.every(f => f(r))); return { data: st.one ? d[0] || null : d, error: null }; }
    window.__writes.push({ t, op: st.op, val: st.val, eqs: st.eqs });
    if (st.op === "upsert") { const k = pk[t]; const i = rows.findIndex(r => k.every(x => r[x] === st.val[x])); if (i >= 0) Object.assign(rows[i], st.val); else rows.push({ ...st.val }); }
    if (st.op === "delete") { for (let i = rows.length - 1; i >= 0; i--) if (st.f.every(f => f(rows[i]))) rows.splice(i, 1); }
    if (st.op === "update") rows.filter(r => st.f.every(f => f(r))).forEach(r => Object.assign(r, st.val));
    return { data: null, error: null };
  }
  return api;
}
const user = { id: U, email: "test@example.com", user_metadata: {} };
window.supabase = { createClient: () => ({ from: q,
  storage: { from: () => ({ remove: async () => ({}), upload: async () => ({}), createSignedUrl: async () => ({ data: { signedUrl: "about:blank" } }) }) },
  auth: {
  onAuthStateChange(cb) { setTimeout(() => cb("SIGNED_IN", { user }), 0); return { data: { subscription: { unsubscribe() {} } } }; },
  getSession: async () => ({ data: { session: { user, access_token: "x" } } }), getUser: async () => ({ data: { user } }),
  signOut: async () => ({}), updateUser: async () => ({}) } }) };
})();
