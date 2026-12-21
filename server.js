// Objectifs — serveur local (aucune dépendance npm).
// - base de données SQLite locale : data/objectifs.db (+ une sauvegarde par jour dans data/backups/)
// - sert l'app sur http://localhost:4747
// - régénère le fond d'écran (Edge headless -> PNG) à chaque modification et chaque jour à minuit
process.removeAllListeners('warning'); // masque l'avertissement "SQLite expérimental"
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { DatabaseSync } = require('node:sqlite');

const PORT = 4747;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_FILE = path.join(DATA_DIR, 'objectifs.db');
const LEGACY_JSON = path.join(DATA_DIR, 'data.json');
const OUT = path.join(ROOT, 'out');
const LOG = path.join(OUT, 'server.log');
for (const d of [DATA_DIR, BACKUP_DIR, OUT]) fs.mkdirSync(d, { recursive: true });
// journal : au-delà de 1 Mo, on garde l'ancien sous server.old.log et on repart à zéro
try { if (fs.statSync(LOG).size > 1e6) fs.renameSync(LOG, LOG.replace(/\.log$/, '.old.log')); } catch {}

const log = (...a) => {
  const line = `[${new Date().toLocaleString('fr-FR')}] ${a.join(' ')}\n`;
  try { fs.appendFileSync(LOG, line); } catch {}
  process.stdout.write(line);
};
const todayISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DEFAULT_GOAL = {
  title: '1 000 000 €', target: 1000000, currency: '€', start: '2027-01-01', end: '2028-12-31',
  baseline: 0, motto: 'Get to work.', sentence: 'Il te reste {jours} jours. Mets-toi au boulot.',
};
const DEFAULT_DISPLAY = { width: 1920, height: 1080 };

// ---------- base de données ----------
const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, target REAL NOT NULL, currency TEXT NOT NULL,
    start TEXT NOT NULL, end TEXT NOT NULL, baseline REAL NOT NULL DEFAULT 0,
    motto TEXT, sentence TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT (datetime('now','localtime')));
  CREATE TABLE IF NOT EXISTS months (
    month TEXT PRIMARY KEY, target REAL, actual REAL, review TEXT, closed INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS month_tasks (
    id TEXT PRIMARY KEY, month TEXT NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, created_at TEXT, carried_from TEXT);
  CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY, note TEXT);
  CREATE TABLE IF NOT EXISTS day_tasks (
    id TEXT PRIMARY KEY, date TEXT NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, created_at TEXT, month_task_id TEXT);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS years (year TEXT PRIMARY KEY, target REAL);
  CREATE TABLE IF NOT EXISTS plan_items (
    id TEXT PRIMARY KEY, scope TEXT NOT NULL, kind TEXT NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, created_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_pi_scope ON plan_items(scope);
  CREATE INDEX IF NOT EXISTS idx_mt_month ON month_tasks(month);
  CREATE INDEX IF NOT EXISTS idx_dt_date ON day_tasks(date);
`);
// colonnes ajoutées après coup
// l'ancien « objectif du jour » a été retiré (déc. 2026) : on supprime sa colonne si elle existe encore
if (db.prepare('PRAGMA table_info(days)').all().some((c) => c.name === 'goal')) db.exec('ALTER TABLE days DROP COLUMN goal');
const DEFAULT_SPECIAL = [{ md: '02-01', label: 'Mon anniversaire' }];

function loadData() {
  const g = db.prepare('SELECT * FROM goals WHERE active = 1 ORDER BY id DESC LIMIT 1').get();
  const goal = g
    ? { title: g.title, target: g.target, currency: g.currency, start: g.start, end: g.end, baseline: g.baseline, motto: g.motto, sentence: g.sentence }
    : { ...DEFAULT_GOAL };
  const disp = db.prepare("SELECT value FROM settings WHERE key = 'display'").get();
  const display = { ...DEFAULT_DISPLAY, ...(disp ? JSON.parse(disp.value) : {}) };
  const months = {};
  for (const m of db.prepare('SELECT * FROM months').all())
    months[m.month] = { target: m.target, actual: m.actual, review: m.review || '', closed: !!m.closed, tasks: [], objectives: [] };
  const newMonth = () => ({ target: null, actual: null, review: '', closed: false, tasks: [], objectives: [] });
  for (const t of db.prepare('SELECT * FROM month_tasks ORDER BY month, position').all()) {
    months[t.month] ||= newMonth();
    months[t.month].tasks.push({ id: t.id, text: t.text, done: !!t.done, doneAt: t.done_at, createdAt: t.created_at, ...(t.carried_from ? { carried: t.carried_from } : {}) });
  }
  // plan de l'année (montant, objectifs, grosses tâches) et objectifs du mois
  const years = {};
  const newYear = () => ({ target: null, objectives: [], tasks: [] });
  for (const y of db.prepare('SELECT * FROM years').all()) years[y.year] = { ...newYear(), target: y.target };
  for (const p of db.prepare('SELECT * FROM plan_items ORDER BY scope, kind, position').all()) {
    const it = { id: p.id, text: p.text, done: !!p.done, doneAt: p.done_at, createdAt: p.created_at };
    if (p.scope.length === 4) (years[p.scope] ||= newYear())[p.kind === 'obj' ? 'objectives' : 'tasks'].push(it);
    else if (p.kind === 'obj') (months[p.scope] ||= newMonth()).objectives.push(it);
  }
  const sp = db.prepare("SELECT value FROM settings WHERE key = 'special'").get();
  const special = sp ? JSON.parse(sp.value) : DEFAULT_SPECIAL;
  const days = {};
  for (const d of db.prepare('SELECT * FROM days').all()) days[d.date] = { note: d.note || '', tasks: [] };
  for (const t of db.prepare('SELECT * FROM day_tasks ORDER BY date, position').all()) {
    days[t.date] ||= { note: '', tasks: [] };
    days[t.date].tasks.push({ id: t.id, text: t.text, done: !!t.done, doneAt: t.done_at, createdAt: t.created_at, ...(t.month_task_id ? { monthTaskId: t.month_task_id } : {}) });
  }
  return { goal, display, special, years, months, days };
}

const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
function saveData(d) {
  backupOncePerDay();
  const G = { ...DEFAULT_GOAL, ...d.goal };
  db.exec('BEGIN');
  try {
    const cur = db.prepare('SELECT id FROM goals WHERE active = 1 ORDER BY id DESC LIMIT 1').get();
    const vals = [String(G.title), n(G.target) ?? 0, String(G.currency || '€'), String(G.start), String(G.end), n(G.baseline) ?? 0, String(G.motto ?? ''), String(G.sentence ?? '')];
    if (cur) db.prepare('UPDATE goals SET title=?, target=?, currency=?, start=?, end=?, baseline=?, motto=?, sentence=? WHERE id=?').run(...vals, cur.id);
    else db.prepare('INSERT INTO goals (title, target, currency, start, end, baseline, motto, sentence) VALUES (?,?,?,?,?,?,?,?)').run(...vals);
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('display', ?)").run(JSON.stringify({ ...DEFAULT_DISPLAY, ...d.display }));
    if (Array.isArray(d.special)) db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('special', ?)").run(JSON.stringify(d.special));

    db.exec('DELETE FROM months; DELETE FROM month_tasks; DELETE FROM days; DELETE FROM day_tasks; DELETE FROM years; DELETE FROM plan_items;');
    const ipi = db.prepare('INSERT OR REPLACE INTO plan_items (id, scope, kind, position, text, done, done_at, created_at) VALUES (?,?,?,?,?,?,?,?)');
    const plan = (scope, kind, arr) => (arr || []).forEach((t, i) => ipi.run(String(t.id), scope, kind, i, String(t.text ?? ''), t.done ? 1 : 0, t.doneAt || null, t.createdAt || null));
    const iy = db.prepare('INSERT INTO years (year, target) VALUES (?,?)');
    for (const [y, Y] of Object.entries(d.years || {})) {
      if (!/^\d{4}$/.test(y)) continue;
      iy.run(y, n(Y.target));
      plan(y, 'obj', Y.objectives); plan(y, 'task', Y.tasks);
    }
    const im = db.prepare('INSERT INTO months (month, target, actual, review, closed) VALUES (?,?,?,?,?)');
    const imt = db.prepare('INSERT OR REPLACE INTO month_tasks (id, month, position, text, done, done_at, created_at, carried_from) VALUES (?,?,?,?,?,?,?,?)');
    for (const [k, m] of Object.entries(d.months || {})) {
      im.run(k, n(m.target), n(m.actual), m.review || '', m.closed ? 1 : 0);
      (m.tasks || []).forEach((t, i) => imt.run(String(t.id), k, i, String(t.text ?? ''), t.done ? 1 : 0, t.doneAt || null, t.createdAt || null, t.carried || null));
      plan(k, 'obj', m.objectives);
    }
    const id = db.prepare('INSERT INTO days (date, note) VALUES (?,?)');
    const idt = db.prepare('INSERT OR REPLACE INTO day_tasks (id, date, position, text, done, done_at, created_at, month_task_id) VALUES (?,?,?,?,?,?,?,?)');
    for (const [k, day] of Object.entries(d.days || {})) {
      id.run(k, day.note || '');
      (day.tasks || []).forEach((t, i) => idt.run(String(t.id), k, i, String(t.text ?? ''), t.done ? 1 : 0, t.doneAt || null, t.createdAt || null, t.monthTaskId || null));
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function backupOncePerDay() {
  const f = path.join(BACKUP_DIR, `objectifs-${todayISO()}.db`);
  if (fs.existsSync(f)) return;
  try { db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); } catch (e) { log('sauvegarde impossible:', e.message); }
  // garde 60 jours de sauvegardes
  const files = fs.readdirSync(BACKUP_DIR).filter((x) => /^objectifs-\d{4}-\d{2}-\d{2}\.db$/.test(x)).sort();
  for (const x of files.slice(0, Math.max(0, files.length - 60))) { try { fs.unlinkSync(path.join(BACKUP_DIR, x)); } catch {} }
}

// migration depuis l'ancienne version (data.json)
if (!db.prepare('SELECT 1 FROM goals LIMIT 1').get()) {
  let initial = { goal: DEFAULT_GOAL, display: DEFAULT_DISPLAY, months: {}, days: {} };
  if (fs.existsSync(LEGACY_JSON)) {
    try {
      const j = JSON.parse(fs.readFileSync(LEGACY_JSON, 'utf8'));
      initial = { ...initial, ...j, goal: { ...DEFAULT_GOAL, ...j.goal } };
      if (initial.goal.motto === 'GET TO WORK.') initial.goal.motto = DEFAULT_GOAL.motto;
      fs.renameSync(LEGACY_JSON, LEGACY_JSON + '.migre');
      log('données migrées depuis data.json');
    } catch (e) { log('migration impossible:', e.message); }
  }
  saveData(initial);
}

// ---------- sauvegarde en ligne (OneDrive + Telegram) ----------
const cloud = require('./cloud')({ db, loadData, log });

// ---------- bot Telegram (tourne sur ce PC tant que Cloudflare n'a pas pris le relais) ----------
// rev : numéro de version des données, pour que l'app et le bot ne s'écrasent jamais
let rev = Date.now();
const bumpRev = () => (rev = Math.max(rev + 1, Date.now()));
const bot = (() => {
  const { createBot, DEFAULT_STATE } = require('./bot/core.mjs');
  const getS = (k, d = null) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? JSON.parse(r.value) : d; };
  const setS = (k, v) => db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(k, JSON.stringify(v));
  const conf = () => getS('telegram', null);
  const status = { running: false, mode: 'arrêté', error: null, last: null };
  async function api(method, body, timeout = 30000) {
    const c = conf(); if (!c || !c.token) throw new Error('Telegram non configuré');
    const r = await fetch(`https://api.telegram.org/bot${c.token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(timeout) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.description || `HTTP ${r.status}`);
    return j.result;
  }
  const store = {
    async load() { return { data: loadData(), state: { ...DEFAULT_STATE, ...getS('bot', {}) } }; },
    async save(data, state, changed) {
      setS('bot', state);
      if (changed) { saveData(data); bumpRev(); scheduleRender(); cloud.afterSave(); cfsync.afterLocalSave(); }
    },
  };
  let inst = null, instKey = null, queue = Promise.resolve();
  const serial = (fn) => (queue = queue.then(fn, fn).catch((e) => { status.error = e.message; log('bot :', e.message); }));
  function get() {
    const c = conf(); if (!c || !c.token || !c.chatId) return null;
    const key = c.token + ':' + c.chatId;
    if (key !== instKey) { inst = createBot({ api, store, chatId: c.chatId, log }); instKey = key; inst.setup().catch(() => {}); }
    return inst;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let webhookCheck = 0, hasWebhook = false;
  async function loop() {
    for (;;) {
      const b = get();
      if (!b) { status.running = false; status.mode = 'arrêté'; await sleep(15000); continue; }
      try {
        if (Date.now() - webhookCheck > 10 * 60e3) { webhookCheck = Date.now(); hasWebhook = !!(await api('getWebhookInfo')).url; }
        if (hasWebhook) { status.running = false; status.mode = 'cloud'; await sleep(60e3); continue; }
        status.running = true; status.mode = 'pc';
        const ups = await api('getUpdates', { offset: getS('bot_offset', 0), timeout: 25, allowed_updates: ['message', 'callback_query'] }, 40000);
        for (const u of ups) { setS('bot_offset', u.update_id + 1); await serial(() => b.handleUpdate(u)); status.last = new Date().toISOString(); }
        status.error = null;
      } catch (e) {
        status.error = e.message;
        if (/webhook/i.test(e.message)) { hasWebhook = true; status.error = null; continue; }
        if (!/timeout|aborted/i.test(e.message)) log('bot :', e.message);
        await sleep(5000);
      }
    }
  }
  setTimeout(loop, 3000);
  setInterval(() => { const b = get(); if (b && !hasWebhook) serial(() => b.tick()); }, 60e3);
  return {
    status: () => ({ ...status, evening: { ...DEFAULT_STATE, ...getS('bot', {}) }.evening }),
    evening: () => ({ ...DEFAULT_STATE, ...getS('bot', {}) }).evening,
    chatId: () => (conf() || {}).chatId,
    recheck() { webhookCheck = 0; hasWebhook = false; },
    setEvening(h) { h = Number(h); if (!(h >= 18 && h <= 23)) throw new Error('heure invalide'); setS('bot', { ...DEFAULT_STATE, ...getS('bot', {}), evening: h }); },
  };
})();

// ---------- synchro avec le bot chez Cloudflare ----------
const cfsync = require('./cfsync')({
  db, loadData, saveData, log,
  onRemoteChange: () => { bumpRev(); scheduleRender(); cloud.afterSave(); },
  botLocal: { evening: () => bot.evening(), setEvening: (h) => bot.setEvening(h) },
});

// ---------- rendu du fond d'écran ----------
const BROWSER = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

const status = { lastRender: null, rendering: false, error: null };
let renderTimer = null, renderAgain = false, lastRenderedDay = null, lastFail = 0, fails = 0;
// profil Edge du rendu : un profil neuf à chaque fois, supprimé après
// (un profil réutilisé peut rester verrouillé ou bloquer Edge en mode invisible, surtout au démarrage de Windows)
const PROFILS = path.join(OUT, 'profils-rendu');
function profilRendu() { return path.join(PROFILS, String(Date.now()) + Math.random().toString(36).slice(2, 6)); }
// (fs.promises.rm et pas rmSync : rmSync ne supprime rien, sans erreur, sous un chemin avec « é » sous Windows)
const effacer = (p) => fs.promises.rm(p, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
function nettoyerProfils() {
  let ds = []; try { ds = fs.readdirSync(PROFILS); } catch {}
  return Promise.all(ds.map((d) => effacer(path.join(PROFILS, d))));
}
for (const d of ['browser-profile', 'browser-profile-secours']) effacer(path.join(OUT, d));

function run(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', (c) => (err += c));
    // en cas de blocage : on arrête tout l'arbre de processus (sinon Edge garde son profil verrouillé)
    const t = setTimeout(() => {
      const fin = () => reject(new Error(`timeout: ${path.basename(cmd)}`));
      try { const k = spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }); k.on('exit', () => setTimeout(fin, 1500)); k.on('error', () => { p.kill(); fin(); }); } catch { p.kill(); fin(); }
    }, timeoutMs);
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('exit', (code) => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} code ${code}: ${err.slice(-400)}`)); });
  });
}

async function render() {
  if (status.rendering) { renderAgain = true; return; }
  status.rendering = true;
  await nettoyerProfils(); // ceux des rendus précédents (Edge a fini de se fermer)
  try {
    if (!BROWSER) throw new Error('Edge/Chrome introuvable');
    const data = loadData();
    const { width, height } = data.display;
    const tpl = fs.readFileSync(path.join(ROOT, 'wallpaper', 'template.html'), 'utf8');
    const inject = `window.DATA=${JSON.stringify(data).replace(/</g, '\\u003c')};window.TODAY="${todayISO()}";window.W=${width};window.H=${height};`;
    const htmlFile = path.join(OUT, 'wallpaper.html');
    fs.writeFileSync(htmlFile, tpl.replace('/*__DATA__*/', inject));

    const png = path.join(OUT, `wallpaper-${Date.now()}.png`), profil = profilRendu();
    await run(BROWSER, [
      '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--force-device-scale-factor=1',
      `--user-data-dir=${profil}`,
      `--window-size=${width},${height}`, '--virtual-time-budget=4000',
      `--screenshot=${png}`, pathToFileURL(htmlFile).href,
    ], 60000);
    if (!fs.existsSync(png)) throw new Error('capture non créée');

    if (!process.env.WP_NOSET) await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'set-wallpaper.ps1'), '-Path', png], 30000);
    fs.copyFileSync(png, path.join(OUT, 'wallpaper.png'));
    for (const f of fs.readdirSync(OUT)) {
      if (/^wallpaper-\d+\.png$/.test(f) && path.join(OUT, f) !== png) { try { fs.unlinkSync(path.join(OUT, f)); } catch {} }
    }
    status.lastRender = new Date().toISOString();
    status.error = null;
    lastRenderedDay = todayISO();
    fails = 0;
    log("fond d'écran mis à jour");
    await renderFond(tpl, inject);
  } catch (e) {
    status.error = String(e.message || e);
    fails++; lastFail = Date.now();
    log('ERREUR rendu:', status.error, `(nouvel essai automatique dans ${Math.min(10, 2 * fails)} min)`);
  } finally {
    setTimeout(() => { if (!status.rendering) nettoyerProfils(); }, 5000); // laisse à Edge le temps de se fermer (jamais pendant un rendu)
    status.rendering = false;
    if (renderAgain) { renderAgain = false; render(); }
  }
}
// décor de l'app : la vague du jour seule (sans les cartes), une fois par jour
async function renderFond(tpl, inject) {
  const day = todayISO(), png = path.join(OUT, `fond-${day}.png`);
  if (fs.existsSync(png)) return;
  try {
    const htmlFile = path.join(OUT, 'fond.html');
    fs.writeFileSync(htmlFile, tpl.replace('/*__DATA__*/', inject.replace(/window\.W=\d+;window\.H=\d+;/, 'window.W=1920;window.H=1080;') + 'window.FOND_SEUL=true;'));
    await run(BROWSER, [
      '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--force-device-scale-factor=1',
      `--user-data-dir=${profilRendu()}`,
      '--window-size=1920,1080', '--virtual-time-budget=4000',
      `--screenshot=${png}`, pathToFileURL(htmlFile).href,
    ], 60000);
    for (const f of fs.readdirSync(OUT)) if (/^fond-\d{4}-\d{2}-\d{2}\.png$/.test(f) && path.join(OUT, f) !== png) { try { fs.unlinkSync(path.join(OUT, f)); } catch {} }
    log("décor de l'app mis à jour");
  } catch (e) { log('ERREUR décor app :', e.message || e); }
}
const latestFond = () => { try { return fs.readdirSync(OUT).filter((f) => /^fond-\d{4}-\d{2}-\d{2}\.png$/.test(f)).sort().pop(); } catch { return null; } };
const scheduleRender = (ms = 1200) => { clearTimeout(renderTimer); renderTimer = setTimeout(render, ms); };

// ---------- HTTP ----------
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, {
    'Content-Type': type, 'Cache-Control': 'no-store',
    // sécurité : pas d'affichage dans un cadre d'un autre site, pas de devinette de type, pas de référent
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer',
    ...extra,
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  // seule l'app locale peut parler au serveur :
  // - Host : bloque un site piégé qui se ferait passer pour « localhost » (DNS rebinding)
  // - Origin : bloque les requêtes envoyées par un autre site ouvert dans le navigateur
  if (!/^(localhost|127\.0\.0\.1):4747$/.test(req.headers.host || '')) return send(res, 403, { error: 'forbidden' });
  if (req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1):4747$/.test(req.headers.origin)) return send(res, 403, { error: 'forbidden' });

  if (url.pathname === '/' || url.pathname === '/index.html')
    return send(res, 200, fs.readFileSync(path.join(ROOT, 'app', 'index.html')), 'text/html; charset=utf-8');
  if (url.pathname.startsWith('/icone/')) {
    const name = path.basename(url.pathname), f = path.join(ROOT, 'app', 'icone', name);
    const types = { '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
    return types[path.extname(name)] && fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), types[path.extname(name)], { 'Cache-Control': 'max-age=86400' }) : send(res, 404, 'not found', 'text/plain');
  }
  if (url.pathname === '/manifest.webmanifest')
    return send(res, 200, JSON.stringify({ name: 'Objectifs', short_name: '1M', start_url: '/', display: 'standalone', background_color: '#0a0a0c', theme_color: '#0a0a0c',
      icons: [{ src: '/icone/logo-256.png', sizes: '256x256', type: 'image/png' }, { src: '/icone/logo-48.png', sizes: '48x48', type: 'image/png' }] }), 'application/manifest+json');
  if (url.pathname === '/fond.png') {
    const f = latestFond();
    return f ? send(res, 200, fs.readFileSync(path.join(OUT, f)), 'image/png', { 'Cache-Control': 'max-age=300' }) : send(res, 404, 'no image', 'text/plain');
  }
  if (url.pathname === '/wallpaper.png') {
    const f = path.join(OUT, 'wallpaper.png');
    return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), 'image/png') : send(res, 404, 'no image', 'text/plain');
  }
  if (url.pathname === '/api/data' && req.method === 'GET') return send(res, 200, { ...loadData(), rev });
  if (url.pathname === '/api/rev') return send(res, 200, { rev });
  if (url.pathname === '/api/data' && req.method === 'PUT') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 20e6) req.destroy(); });
    req.on('end', () => {
      try {
        const d = JSON.parse(body);
        if (!d || typeof d !== 'object' || !d.goal) throw new Error('données invalides');
        if (d.rev != null && d.rev !== rev) return send(res, 409, { error: 'stale', rev });
        saveData(d);
        bumpRev();
        cfsync.afterLocalSave();
        scheduleRender();
        cloud.afterSave();
        send(res, 200, { ok: true, rev });
      } catch (e) { send(res, 400, { error: String(e.message || e) }); }
    });
    return;
  }
  if (url.pathname === '/api/export')
    return send(res, 200, JSON.stringify(loadData(), null, 2), 'application/json; charset=utf-8',
      { 'Content-Disposition': `attachment; filename="objectifs-${todayISO()}.json"` });
  if (url.pathname === '/api/render' && req.method === 'POST') { scheduleRender(10); return send(res, 200, { ok: true }); }
  if (url.pathname === '/api/status') return send(res, 200, { ...status, db: DB_FILE, backups: BACKUP_DIR });
  if (url.pathname === '/api/cloud' && req.method === 'GET') return send(res, 200, { ...cloud.status(), bot: bot.status(), cf: cfsync.status() });
  if (url.pathname.startsWith('/api/cloud/') && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', async () => {
      try {
        const j = body ? JSON.parse(body) : {};
        const action = url.pathname.slice('/api/cloud/'.length);
        let out = { ok: true };
        if (action === 'telegram') out = await cloud.connect(j.token);
        else if (action === 'disconnect') cloud.disconnect();
        else if (action === 'backup') out = { ok: cloud.backupNow() };
        else if (action === 'send') await cloud.sendNow();
        else if (action === 'botphoto') out = await cloud.botPhoto();
        else if (action === 'evening') { bot.setEvening(j.hour); cfsync.afterLocalSave(); }
        else if (action === 'cfkey') out = cfsync.newKey();
        else if (action === 'cfreveal') out = cfsync.revealKey();
        else if (action === 'cfconnect') { out = await cfsync.connect(j.url, bot.chatId()); bot.recheck(); }
        else if (action === 'cfdisconnect') { await cfsync.disconnect(); bot.recheck(); }
        else if (action === 'cfsync') { await cfsync.syncNow(); }
        else return send(res, 404, { error: 'not found' });
        send(res, 200, { ...out, status: { ...cloud.status(), bot: bot.status(), cf: cfsync.status() } });
      } catch (e) { send(res, 400, { error: String(e.message || e), status: { ...cloud.status(), bot: bot.status(), cf: cfsync.status() } }); }
    });
    return;
  }
  send(res, 404, { error: 'not found' });
});

// une erreur imprévue (réseau coupé, Telegram indisponible…) est notée dans le journal
// au lieu d'arrêter le serveur : le fond d'écran et la synchro continuent de tourner
process.on('unhandledRejection', (e) => log('erreur non gérée :', (e && e.stack) || e));
process.on('uncaughtException', (e) => log('exception non gérée :', (e && e.stack) || e));

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { log('déjà lancé, sortie.'); process.exit(0); }
  throw e;
});
server.listen(PORT, '127.0.0.1', () => {
  log(`prêt sur http://localhost:${PORT}`);
  backupOncePerDay();
  setTimeout(render, process.uptime() < 5 && require('os').uptime() < 600 ? 20000 : 0);
  setInterval(() => {
    if (status.rendering) return;
    if (fails && Date.now() - lastFail >= Math.min(10, 2 * fails) * 60e3) return render();
    if (lastRenderedDay && lastRenderedDay !== todayISO()) render();
  }, 60 * 1000);
});
