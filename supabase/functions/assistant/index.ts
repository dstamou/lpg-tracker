// Narrow write API for the Telegram assistant (n8n).
//
// n8n sends `x-assistant-token`; this function checks it and acts for one user only,
// with the service-role key Supabase gives every function. n8n never holds a
// database key or password, and the token can only do the actions below.
//
// Secrets:  ASSISTANT_TOKEN, ASSISTANT_USER_ID
// Deploy:   supabase functions deploy assistant --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2";

const TOKEN = Deno.env.get("ASSISTANT_TOKEN") ?? "";
const USER_ID = Deno.env.get("ASSISTANT_USER_ID") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const UNDO_TABLES = ["readings", "pressure_logs", "incidents"];
const UNDO_WINDOW_MS = 24 * 3600 * 1000;

class BadRequest extends Error {}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function sameToken(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0 && expected.length >= 16;
}

// ── Input checks ─────────────────────────────────────────────────────

function date(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v + "T00:00:00Z")))
    throw new BadRequest("date must be YYYY-MM-DD");
  // One day of slack, as the caller's timezone may be ahead of UTC.
  const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  if (v > latest) throw new BadRequest("date is in the future");
  return v;
}

function num(v: unknown, name: string, min: number, max: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw new BadRequest(`${name} must be between ${min} and ${max}`);
  return Math.round(n * 100) / 100;
}

const optNum = (v: unknown, name: string, min: number, max: number) =>
  v == null || v === "" ? null : num(v, name, min, max);

const text = (v: unknown, max = 500) => (v == null || String(v).trim() === "" ? null : String(v).trim().slice(0, max));

function uuid(v: unknown): string {
  if (typeof v !== "string" || !/^[0-9a-f-]{36}$/i.test(v)) throw new BadRequest("id must be a uuid");
  return v;
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

// ── Actions ──────────────────────────────────────────────────────────

async function context() {
  const newest = { ascending: false };
  const [settings, readings, pressure, incidents, deliveries] = await Promise.all([
    db.from("user_settings")
      .select("capacity,currency,safety_pct,lead_days,pressure_target,pressure_min,pressure_max")
      .eq("user_id", USER_ID).maybeSingle(),
    db.from("readings").select("date,level,note").eq("user_id", USER_ID)
      .order("date", newest).order("created_at", newest).limit(10),
    db.from("pressure_logs").select("date,bar,refilled_to,system_hot,note").eq("user_id", USER_ID)
      .order("date", newest).order("created_at", newest).limit(15),
    db.from("incidents").select("date,code,level,action").eq("user_id", USER_ID)
      .order("date", newest).limit(5),
    db.from("deliveries").select("date,litres,total,supplier,level_after").eq("user_id", USER_ID)
      .order("date", newest).limit(1),
  ]);
  return {
    settings: {
      capacity_l: 1000, currency: "€", safety_pct: 25, lead_days: 7,
      pressure_target: 1.8, pressure_min: 1.2, pressure_max: 2.5,
      ...renameSettings(check(settings)),
    },
    readings_newest_first: check(readings),
    pressure_newest_first: check(pressure),
    faults_newest_first: check(incidents),
    last_delivery: check(deliveries)[0] ?? null,
  };
}

function renameSettings(s: Record<string, unknown> | null) {
  if (!s) return {};
  const { capacity, ...rest } = s;
  return Object.fromEntries(
    Object.entries({ capacity_l: capacity, ...rest })
      .filter(([, v]) => v != null)
      .map(([k, v]) => [k, typeof v === "string" && k !== "currency" ? Number(v) : v]),
  );
}

async function insert(table: string, row: Record<string, unknown>) {
  const data = check(await db.from(table).insert({ user_id: USER_ID, ...row }).select().single());
  return { table, row: data };
}

async function logReading(p: Record<string, unknown>) {
  return insert("readings", { date: date(p.date), level: num(p.level, "level", 0, 100), note: text(p.note) });
}

async function logPressure(p: Record<string, unknown>) {
  const bar = num(p.bar, "bar", 0, 6), refilled = optNum(p.refilled_to, "refilled_to", 0, 6);
  if (refilled != null && refilled <= bar) throw new BadRequest("refilled_to must be higher than bar");
  return insert("pressure_logs", {
    date: date(p.date), bar, refilled_to: refilled, system_hot: p.hot === true, note: text(p.note),
  });
}

// Mark the latest same-day reading as a top-up ("topped up to 1.8" after sending the gauge).
async function setTopup(p: Record<string, unknown>) {
  const d = date(p.date), refilled = num(p.refilled_to, "refilled_to", 0, 6);
  const rows = check(await db.from("pressure_logs").select("id,bar").eq("user_id", USER_ID)
    .eq("date", d).is("refilled_to", null).order("created_at", { ascending: false }).limit(1));
  if (!rows.length)
    throw new BadRequest(`no pressure reading on ${d} to mark as topped up: send the pressure before the top-up first`);
  if (refilled <= +rows[0].bar)
    throw new BadRequest(`refilled_to must be higher than the reading before it (${rows[0].bar} bar)`);
  const row = check(await db.from("pressure_logs").update({ refilled_to: refilled })
    .eq("id", rows[0].id).eq("user_id", USER_ID).select().single());
  return { table: "pressure_logs", row };
}

async function clearTopup(p: Record<string, unknown>) {
  const row = check(await db.from("pressure_logs").update({ refilled_to: null })
    .eq("id", uuid(p.id)).eq("user_id", USER_ID).select().maybeSingle());
  if (!row) throw new BadRequest("entry not found");
  return { table: "pressure_logs", row };
}

async function logFault(p: Record<string, unknown>) {
  const d = date(p.date), code = text(p.code, 20), action = text(p.action);
  if (!code && !action) throw new BadRequest("give a fault code or what happened");
  // Tank level from the latest reading on or before the fault, like the app's fallback.
  const prev = check(await db.from("readings").select("level").eq("user_id", USER_ID).lte("date", d)
    .order("date", { ascending: false }).order("created_at", { ascending: false }).limit(1));
  return insert("incidents", { date: d, code, action, level: prev[0]?.level ?? null });
}

async function remove(p: Record<string, unknown>) {
  const table = String(p.table);
  if (!UNDO_TABLES.includes(table)) throw new BadRequest("that table can't be changed here");
  const id = uuid(p.id);
  const found = check(await db.from(table).select("id,created_at").eq("id", id).eq("user_id", USER_ID).maybeSingle());
  if (!found) throw new BadRequest("entry not found");
  if (Date.now() - Date.parse(found.created_at) > UNDO_WINDOW_MS)
    throw new BadRequest("only entries from the last 24 hours can be removed here: use the app");
  check(await db.from(table).delete().eq("id", id).eq("user_id", USER_ID));
  return { table, deleted: id };
}

const ACTIONS: Record<string, (p: Record<string, unknown>) => Promise<unknown>> = {
  context, log_reading: logReading, log_pressure: logPressure, set_topup: setTopup,
  clear_topup: clearTopup, log_fault: logFault, delete: remove,
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "POST only" });
  if (!TOKEN || !USER_ID) return json(500, { ok: false, error: "ASSISTANT_TOKEN and ASSISTANT_USER_ID must be set" });
  if (!sameToken(req.headers.get("x-assistant-token") ?? "", TOKEN)) return json(401, { ok: false, error: "unauthorised" });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(400, { ok: false, error: "body must be JSON" }); }
  const run = ACTIONS[String(body?.action)];
  if (!run) return json(400, { ok: false, error: `unknown action; use one of ${Object.keys(ACTIONS).join(", ")}` });

  try {
    return json(200, { ok: true, ...(await run(body) as object) });
  } catch (e) {
    const bad = e instanceof BadRequest;
    if (!bad) console.error(e);
    return json(bad ? 400 : 500, { ok: false, error: (e as Error).message });
  }
});
