// Synchro entre ce PC et le bot chez Cloudflare.
// Le PC envoie chaque modification faite dans l'app ; il récupère toutes les 20 s ce qui a été fait sur Telegram.
// Si les deux ont changé en même temps, on fusionne tâche par tâche (rien n'est perdu).
const crypto = require('crypto');

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const isList = (a) => Array.isArray(a) && a.every((x) => isObj(x) && x.id);

// fusion à trois : base = dernière version commune
function merge(base, local, remote) {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  if (isList(local) && isList(remote)) {
    const B = new Map((isList(base) ? base : []).map((x) => [x.id, x]));
    const L = new Map(local.map((x) => [x.id, x])), R = new Map(remote.map((x) => [x.id, x]));
    const out = [];
    for (const id of [...remote.map((x) => x.id), ...local.map((x) => x.id).filter((id) => !R.has(id))]) {
      const b = B.get(id), l = L.get(id), r = R.get(id);
      if (l && r) out.push(merge(b, l, r));
      else if (l) { if (!b || !same(l, b)) out.push(l); }   // supprimée de l'autre côté sans y avoir été modifiée → on supprime
      else if (r) { if (!b || !same(r, b)) out.push(r); }
    }
    return out;
  }
  if (isObj(local) && isObj(remote)) {
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge(isObj(base) ? base[k] : undefined, local[k], remote[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return local; // vrai conflit sur une même valeur : ce qui a été fait sur le PC gagne
}

module.exports = function cfsync({ db, loadData, saveData, onRemoteChange, botLocal, log }) {
  const getS = (k, d = null) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? JSON.parse(r.value) : d; };
  const setS = (k, v) => db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(k, JSON.stringify(v));
  const conf = () => getS('cf', null);
  const status = { last: null, error: null, busy: false };
  let pushTimer = null, dirty = false;

  async function call(method, path, body) {
    const c = conf();
    if (!c || !c.url || !c.secret) throw new Error('Cloudflare non connecté');
    const r = await fetch(c.url + path, {
      method, headers: { Authorization: `Bearer ${c.secret}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) return { conflict: true, ...j };
    if (!r.ok) throw new Error(j.error || `Cloudflare : HTTP ${r.status}`);
    return j;
  }
  const strip = (d) => { const { rev, ...rest } = d; return rest; };
  const base = () => getS('cf_base', null);

  // applique une version reçue du cloud, en gardant ce qui a changé ici entre-temps
  function absorb(remote, rev) {
    const local = strip(loadData()), b = base();
    const merged = dirty && b ? merge(b, local, remote) : remote;
    if (!same(merged, local)) { saveData(merged); onRemoteChange(); }
    setS('cf_base', remote); setS('cf', { ...conf(), rev });
    return !same(merged, remote); // il reste des changements locaux à envoyer
  }

  async function push() {
    const c = conf(); if (!c || !c.connected) return;
    for (let i = 0; i < 3; i++) {
      const data = strip(loadData());
      const r = await call('PUT', '/sync', { baseRev: c.rev ?? 0, data, evening: botLocal.evening() });
      if (!r.conflict) { setS('cf_base', data); setS('cf', { ...conf(), rev: r.rev }); dirty = false; return; }
      if (!absorb(r.data, r.rev)) { dirty = false; return; }
      c.rev = r.rev;
    }
  }
  async function pull() {
    const c = conf(); if (!c || !c.connected) return;
    const r = await call('GET', `/sync?since=${c.rev ?? 0}`);
    if (r.evening && r.evening !== botLocal.evening()) botLocal.setEvening(r.evening);
    if (r.same || !r.data) return;
    if (absorb(r.data, r.rev)) await push();
  }
  async function run(fn) {
    if (status.busy) return; status.busy = true;
    try { await fn(); status.error = null; status.last = new Date().toISOString(); }
    catch (e) { status.error = e.message; if (!/timeout|aborted|fetch failed/i.test(e.message)) log('Cloudflare :', e.message); }
    finally { status.busy = false; }
  }
  setInterval(() => run(async () => { if (dirty) await push(); await pull(); }), 20000);

  return {
    afterLocalSave() { if (!(conf() || {}).connected) return; dirty = true; clearTimeout(pushTimer); pushTimer = setTimeout(() => run(push), 1500); },
    status() {
      const c = conf() || {};
      return { hasKey: !!c.secret, url: c.url || null, connected: !!c.connected, last: status.last, error: status.error };
    },
    // étape 1 : une clé secrète, à coller dans Cloudflare (secret SYNC_SECRET)
    newKey() {
      const c = conf() || {};
      if (c.connected) throw new Error("Déconnecte d'abord Cloudflare");
      const secret = crypto.randomBytes(32).toString('hex');
      setS('cf', { secret, url: null, connected: false });
      return { key: secret };
    },
    revealKey() { const c = conf(); return { key: c && c.secret ? c.secret : null }; },
    // étape 2 : l'adresse du Worker ; on vérifie, on envoie les données, puis Telegram est branché sur Cloudflare
    async connect(u, chatId) {
      const c = conf();
      if (!c || !c.secret) throw new Error("Crée d'abord la clé de synchro");
      let url;
      try { url = new URL(String(u || '').trim()); } catch { throw new Error("Ce n'est pas une adresse valide (ex. https://objectifs-bot.ton-nom.workers.dev)"); }
      if (url.protocol !== 'https:') throw new Error("L'adresse doit commencer par https://");
      if (!chatId) throw new Error("Connecte d'abord Telegram");
      setS('cf', { ...c, url: url.origin, connected: false });
      const h = await call('GET', '/health');
      if (!h.bot || h.bot.error) throw new Error('Le Worker répond, mais le jeton du bot ne marche pas : vérifie le secret BOT_TOKEN dans Cloudflare' + (h.bot && h.bot.error ? ` (${h.bot.error})` : ''));
      // si le cloud a déjà des données (reconnexion, ou PC restauré depuis une sauvegarde plus ancienne),
      // on fusionne d'abord : rien de ce qui a été fait sur Telegram n'est écrasé.
      // cf_base (gardé dans les sauvegardes) = dernière version commune ; sans elle, on additionne les deux.
      const r = await call('GET', '/sync?since=-1');
      if (r.data && r.data.goal) {
        const local = strip(loadData()), merged = merge(base(), local, r.data);
        if (!same(merged, local)) { saveData(merged); onRemoteChange(); }
      }
      setS('cf', { ...conf(), rev: r.rev || 0, connected: true });
      dirty = true;
      await push();
      await call('POST', '/setup', { chatId, evening: botLocal.evening() });
      status.error = null; status.last = new Date().toISOString();
      return { ok: true, bot: h.bot };
    },
    async disconnect() {
      try { await call('POST', '/teardown'); } catch (e) { log('Cloudflare teardown :', e.message); }
      db.prepare("DELETE FROM settings WHERE key IN ('cf', 'cf_base')").run();
      status.error = null;
    },
    syncNow: () => run(async () => { if (dirty) await push(); await pull(); }),
    merge,
  };
};
