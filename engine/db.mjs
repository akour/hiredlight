// Tiny Supabase REST client for the engine (service-role key, server side only).
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

export function configured() {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
}

export async function db(path, init = {}) {
  const headers = { apikey: SUPABASE_SERVICE_ROLE_KEY, "content-type": "application/json", ...(init.headers || {}) };
  if (!SUPABASE_SERVICE_ROLE_KEY.startsWith("sb_secret_")) headers.authorization = `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!response.ok) throw new Error(`Supabase ${response.status} on ${path.split("?")[0]}: ${await response.text()}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function upsert(table, rows, conflict, chunk = 500) {
  for (let i = 0; i < rows.length; i += chunk) {
    await db(`${table}?on_conflict=${conflict}`, {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows.slice(i, i + chunk))
    });
  }
}

export async function allRows(path, page = 1000) {
  const out = [];
  for (let from = 0; ; from += page) {
    const rows = await db(path, { headers: { range: `${from}-${from + page - 1}` } });
    out.push(...rows);
    if (rows.length < page) return out;
  }
}

export async function loadSettings() {
  const rows = await db("settings?select=key,value");
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}
