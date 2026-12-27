// Renders the real app (../../app/index.html) with a stubbed Supabase client and
// synthetic weather, then saves marketing screenshots to ../img.
// Usage: node landing/tools/capture.mjs   (needs Playwright with Chromium)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.resolve(here, '../img');

// ── Deterministic demo data ─────────────────────────────────────────
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(s) + n * 864e5));
const doy = s => (Date.parse(s) - Date.parse(s.slice(0, 4) + '-01-01')) / 864e5;
// Fixed "today" so every run, desktop and phone, shows the same moment and the same
// numbers. The page's clock is frozen to it too (see page()). Override with CAPTURE_DATE.
const TODAY = process.env.CAPTURE_DATE || '2026-12-21';
const tempCache = {};
function temps(s) {
  if (!tempCache[s]) {
    const avg = 12.5 + 10.5 * Math.sin(2 * Math.PI * (doy(s) - 110) / 365) + (rnd() - 0.5) * 5;
    const range = 4 + rnd() * 4;
    tempCache[s] = { max: +(avg + range).toFixed(1), min: +(avg - range).toFixed(1) };
  }
  return tempCache[s];
}
const START = addDays(TODAY, -3 * 365 - 30);
for (let d = START; d <= addDays(TODAY, 20); d = addDays(d, 1)) temps(d);

const CAP = 1000, uid = 'demo-user';
const readings = [], deliveries = [];
let level = 78, d = addDays(TODAY, -560), next = d, n = 0;
const id = p => p + '-' + (++n);
const priceOn = s => +(0.92 + 0.06 * Math.sin(Date.parse(s) / 864e5 / 120)).toFixed(3);
while (d <= TODAY) {
  const t = temps(d), hdd = Math.max(0, 18 - (t.max + t.min) / 2);
  level -= (2.6 + 1.45 * hdd) * (0.9 + rnd() * 0.2) / CAP * 100;
  if (level < 24) {
    const before = Math.round(level), after = 80, litres = (after - level) / 100 * CAP;
    const price = priceOn(d), net = litres * price / 1.24;
    deliveries.push({ id: id('d'), user_id: uid, date: d, litres: +litres.toFixed(0), litres_15c: +(litres * 0.985).toFixed(0),
      kg: +(litres * 0.51).toFixed(0), specific_gravity: 0.51, net_amount: +net.toFixed(2), vat: +(net * 0.24).toFixed(2),
      total: +(litres * price).toFixed(2), supplier: rnd() > 0.4 ? 'Northgas' : 'Valley Propane', level_before: before, level_after: after, note: null });
    readings.push({ id: id('r'), date: d, level: before, price: null, note: 'Before refill', created_at: d + 'T08:00:00Z' });
    readings.push({ id: id('r'), date: d, level: after, price, note: 'Refilled', created_at: d + 'T15:00:00Z' });
    level = after; next = addDays(d, 6);
  } else if (d >= next) {
    readings.push({ id: id('r'), date: d, level: Math.round(level), price: null, note: '', created_at: d + 'T08:00:00Z' });
    next = addDays(d, 5 + Math.floor(rnd() * 6));
  }
  d = addDays(d, 1);
}
if (readings.at(-1).date !== TODAY) readings.push({ id: id('r'), date: TODAY, level: Math.round(level), price: null, note: '', created_at: TODAY + 'T08:00:00Z' });

const pressure = [];
let bar = 1.8;
for (let p = addDays(TODAY, -120); p <= TODAY; p = addDays(p, 3 + Math.floor(rnd() * 3))) {
  bar -= 0.012 * 4 * (1 + (Date.parse(p) - Date.parse(TODAY)) / 864e5 / -400);
  const hot = rnd() > 0.82;
  if (bar <= 1.24) {
    pressure.push({ id: id('p'), date: p, bar: +bar.toFixed(2), refilled_to: 1.8, system_hot: false, note: null, created_at: p + 'T09:00:00Z' });
    bar = 1.8;
  } else pressure.push({ id: id('p'), date: p, bar: +(bar + (hot ? 0.4 : 0) + (rnd() - 0.5) * 0.04).toFixed(2), refilled_to: null, system_hot: hot,
    note: rnd() > 0.85 ? 'via Telegram' : null, created_at: p + 'T07:30:00Z' });
}
const incidents = [
  { id: id('i'), date: addDays(TODAY, -300), code: 'F.28', level: 19, outside_temp: 1.5, action: 'Reset boiler, ordered gas' },
  { id: id('i'), date: addDays(TODAY, -190), code: 'F.22', level: 54, outside_temp: 9.0, action: 'Topped up pressure to 1.8 bar' },
  { id: id('i'), date: addDays(TODAY, -38), code: 'F.22', level: 61, outside_temp: 4.0, action: 'Topped up, reset' },
  { id: id('i'), date: addDays(TODAY, -9), code: 'F.28', level: 27, outside_temp: -1.0, action: 'Reset boiler' },
];
const settings = { user_id: uid, capacity: CAP, price: 0.95, alert_pct: 25, currency: '€', city: 'Ioannina, Greece', lat: 39.665, lon: 20.853,
  alert_mode: 'auto', lead_days: 7, safety_pct: 20, winter_pct: 35, shoulder_pct: 30, summer_pct: 20, gauge_err: 3, baseline_lpd: null,
  pressure_target: 1.8, pressure_min: 1.2, pressure_max: 2.5 };
const db = { user_settings: [settings], readings, deliveries, incidents, pressure_logs: pressure };

// ── Fake supabase-js (just the calls the app makes) ─────────────────
const fakeSupabase = `
const DB = ${JSON.stringify(db)};
const user = { id: '${uid}', email: 'demo@lpg-tracker.app' };
function q(table) {
  let rows = DB[table] || [], single = false;
  const b = {
    select() { return b; }, eq() { return b; }, order() { return b; }, delete() { return b; },
    insert(r) { rows = (Array.isArray(r) ? r : [r]).map(x => ({ id: 'n' + Math.random(), ...x })); return b; },
    upsert(r) { rows = [r]; return b; },
    maybeSingle() { single = true; return b; }, single() { single = true; return b; },
    then(res, rej) { return Promise.resolve({ data: single ? (rows[0] ?? null) : rows, error: null }).then(res, rej); }
  };
  return b;
}
export function createClient() {
  return {
    from: q,
    auth: {
      getSession: async () => ({ data: { session: { user } } }),
      getUser: async () => ({ data: { user } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({}), signInWithPassword: async () => ({}), signUp: async () => ({})
    }
  };
}`;

function weather(url) {
  const u = new URL(url);
  const s = u.searchParams.get('start_date'), e = u.searchParams.get('end_date');
  const time = [], max = [], min = [];
  for (let x = s; x <= e; x = addDays(x, 1)) { const t = temps(x); time.push(x); max.push(t.max); min.push(t.min); }
  const body = { daily: { time, temperature_2m_max: max, temperature_2m_min: min } };
  if (u.hostname.startsWith('api.')) body.current = { time: TODAY + 'T09:00', temperature_2m: 3.4, weather_code: 3 };
  return JSON.stringify(body);
}

// ── Serve + capture ─────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/app/index.html`;

async function page(browser, opts) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  await p.route('**/@supabase/supabase-js@2/**', r => r.fulfill({ contentType: 'text/javascript', body: fakeSupabase }));
  await p.route(/open-meteo\.com/, r => r.fulfill({ contentType: 'application/json', body: weather(r.request().url()) }));
  // Optional local copies for offline/sandboxed runs: VENDOR=<dir with node_modules of
  // chart.js@4.4.1, @fontsource/bricolage-grotesque, @fontsource/instrument-sans>.
  const V = process.env.VENDOR;
  if (V) {
    const nm = path.join(V, 'node_modules');
    await p.route(/cdnjs\.cloudflare\.com\/.*chart\.umd\.js/, r => r.fulfill({ contentType: 'text/javascript', path: path.join(nm, 'chart.js/dist/chart.umd.js') }));
    const face = (fam, pkg, w) => `@font-face{font-family:'${fam}';font-weight:${w};font-style:normal;src:url(https://fonts.local/${pkg}/files/${pkg}-latin-${w}-normal.woff2) format('woff2')}`;
    const css = [500, 700].map(w => face('Bricolage Grotesque', 'bricolage-grotesque', w)).join('') +
                [400, 500, 600].map(w => face('Instrument Sans', 'instrument-sans', w)).join('');
    await p.route(/fonts\.googleapis\.com/, r => r.fulfill({ contentType: 'text/css', body: css }));
    await p.route(/fonts\.local/, r => r.fulfill({ contentType: 'font/woff2', path: path.join(nm, '@fontsource', new URL(r.request().url()).pathname) }));
  }
  p.on('pageerror', e => console.error('pageerror:', e.message));
  await p.clock.setFixedTime(new Date(TODAY + 'T09:00:00'));
  await p.goto(base);
  await p.waitForFunction(() => document.getElementById('wx-now')?.querySelector('.wx-pair'), null, { timeout: 20000 });
  await p.waitForTimeout(800);
  return { ctx, p };
}
async function tab(p, name) {
  await p.evaluate(n => window.switchTab(n), name);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(900);
}
const shot = (p, name, extra = {}) => p.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled', ...extra });

// Screenshot one or more panels (found by their <h2> text) as a single crop.
async function panels(p, name, headings, { maxH = 0, pad = 0 } = {}) {
  const box = await p.evaluate(({ headings, pad }) => {
    const els = headings.map(h => [...document.querySelectorAll('.tab-content.active .panel h2')]
      .find(x => x.textContent.trim().startsWith(h))?.closest('.panel'));
    if (els.some(e => !e)) return null;
    els[0].scrollIntoView({ block: 'start' }); window.scrollBy(0, -24);
    const rs = els.map(e => e.getBoundingClientRect());
    const x = Math.min(...rs.map(r => r.left)) - pad, y = Math.min(...rs.map(r => r.top)) - pad;
    return { x, y: y + window.scrollY, width: Math.max(...rs.map(r => r.right)) + pad - x, height: Math.max(...rs.map(r => r.bottom)) + pad - y };
  }, { headings, pad });
  if (!box) throw new Error('panel not found: ' + headings);
  if (maxH) box.height = Math.min(box.height, maxH);
  await shot(p, name, { fullPage: true, clip: box });
}

const browser = await chromium.launch();
const only = process.argv[2];
try {
  for (const scheme of ['light', 'dark']) {
    if (only && only !== scheme) continue;
    const { ctx, p } = await page(browser, { viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2, colorScheme: scheme });
    const sfx = scheme === 'dark' ? '-dark' : '';
    await tab(p, 'dashboard');
    await shot(p, 'app' + sfx);                                   // whole window, top of the dashboard
    await panels(p, 'chart' + sfx, ['Use and temperature'], { pad: 12 });
    await panels(p, 'outlook' + sfx, ['Rest of the heating season', 'Season outlook'].slice(0, 1), { pad: 12, maxH: 484 });
    await tab(p, 'weather');
    await panels(p, 'forecast' + sfx, ['Forecast for your tank'], { pad: 12 });
    await panels(p, 'heatloss' + sfx, ['Use against temperature', 'House heat loss'], { pad: 12 });
    await tab(p, 'deliveries');
    await p.fill('#q-price', '1.02'); await p.dispatchEvent('#q-price', 'input'); await p.waitForTimeout(300);
    await panels(p, 'prices' + sfx, ['Price paid', 'Check a quote'], { pad: 12 });
    await panels(p, 'deliveries' + sfx, ['All deliveries'], { pad: 12, maxH: 386 });
    await tab(p, 'boiler');
    await panels(p, 'pressure' + sfx, ['Pressure trend'], { pad: 12 });
    await panels(p, 'faults' + sfx, ['When faults happen', 'All faults'], { pad: 12 });
    await ctx.close();
  }
  if (!only || only === 'mobile') {
    // The iPhone 13 preset's viewport (390×664) is Safari's visible area, which looks
    // squat in a phone frame. Capture the full 390×844 screen minus the 47px status
    // bar, which the landing page draws on top, so the framed screen is true 19.5:9.
    const phone = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 - 47 } };
    for (const scheme of ['light', 'dark']) {
      const { ctx, p } = await page(browser, { ...phone, colorScheme: scheme });
      const sfx = scheme === 'dark' ? '-dark' : '';
      for (const t of ['dashboard', 'log', 'boiler']) { await tab(p, t); await shot(p, `mobile-${t}${sfx}`); }
      await ctx.close();
    }
  }
} finally { await browser.close(); server.close(); }
console.log('done →', out);
// Convert to WebP for the page if a converter is available (keeps the PNGs out of git).
try {
  const { execFileSync } = await import('node:child_process');
  execFileSync('python3', ['-c', `
import glob, os
from PIL import Image
for f in glob.glob(os.path.join(${JSON.stringify(out)}, '*.png')):
    Image.open(f).save(f[:-4] + '.webp', quality=84, method=6)
    os.remove(f)
`], { stdio: 'inherit' });
} catch (e) { console.warn('WebP conversion skipped:', e.message); }
