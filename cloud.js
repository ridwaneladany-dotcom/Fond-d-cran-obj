// Sauvegarde en ligne : OneDrive (copie de la base + récap hebdo) et Telegram (récap du dimanche soir).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { DatabaseSync } = require('node:sqlite');

const pad = (n) => String(n).padStart(2, '0');
const localISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const addDays = (s, n) => new Date(pd(s) + n * 864e5).toISOString().slice(0, 10);
const fdate = (s, o) => new Date(pd(s)).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...o });
const escH = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const WEEKLY_DAY = 0;   // dimanche
const WEEKLY_HOUR = 20; // 20 h

module.exports = function cloud({ db, loadData, log }) {
  const getS = (k, d = null) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? JSON.parse(r.value) : d; };
  const setS = (k, v) => db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(k, JSON.stringify(v));

  const ONEDRIVE = [process.env.OneDrive, process.env.OneDriveConsumer, path.join(os.homedir(), 'OneDrive')].find((p) => p && fs.existsSync(p));
  const DIR = ONEDRIVE ? path.join(ONEDRIVE, 'Objectifs - sauvegardes') : null;
  const errors = { onedrive: null, telegram: null };
  let busy = false, lastAttempt = 0, latestTimer = null;

  // copie propre de la base, sans le jeton Telegram
  function copyDb(dest) {
    const tmp = dest + '.tmp';
    try { fs.unlinkSync(tmp); } catch {}
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const c = new DatabaseSync(tmp);
    c.exec("DELETE FROM settings WHERE key IN ('telegram', 'cf')");
    c.close();
    try { fs.unlinkSync(dest); } catch {}
    fs.renameSync(tmp, dest);
  }

  // ---------- OneDrive ----------
  function syncLatest() {
    if (!DIR) { errors.onedrive = 'Dossier OneDrive introuvable'; return false; }
    try {
      fs.mkdirSync(DIR, { recursive: true });
      copyDb(path.join(DIR, 'objectifs-derniere-version.db'));
      fs.writeFileSync(path.join(DIR, 'objectifs-derniere-version.json'), JSON.stringify(loadData(), null, 2));
      const lisezMoi = path.join(DIR, 'LISEZ-MOI.txt'), notice =
        "Sauvegardes de l'app Objectifs.\r\n\r\n" +
        "- objectifs-derniere-version.db : la base complete, mise a jour automatiquement.\r\n" +
        "- objectifs-derniere-version.json : les memes donnees, lisibles dans n'importe quel editeur.\r\n" +
        "- Hebdo\\ : une copie de la base + un recap lisible chaque dimanche soir.\r\n\r\n" +
        "Pour restaurer sur un nouveau PC : reinstalle l'app, arrete-la, copie le fichier .db dans le dossier data\\ en le renommant objectifs.db, puis relance-la.\r\n" +
        "Ensuite, dans l'app (Sauvegarde) : recolle le jeton du bot Telegram, cree une nouvelle cle de synchro, colle-la dans Cloudflare (secret SYNC_SECRET), puis reconnecte Cloudflare.\r\n" +
        "A la reconnexion, ce que tu as fait sur Telegram depuis la sauvegarde est recupere : rien n'est ecrase.\r\n";
      if (!fs.existsSync(lisezMoi) || fs.readFileSync(lisezMoi, 'utf8') !== notice) fs.writeFileSync(lisezMoi, notice);
      setS('od_last', new Date().toISOString());
      errors.onedrive = null;
      return true;
    } catch (e) { errors.onedrive = e.message; log('OneDrive :', e.message); return false; }
  }
  const afterSave = () => { clearTimeout(latestTimer); latestTimer = setTimeout(syncLatest, 60 * 1000); };

  // ---------- récap ----------
  function buildRecap(ws) {
    const D = loadData(), G = D.goal, we = addDays(ws, 6), T = localISO();
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const cur = G.currency || '€';
    const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
    const money = (v) => nf.format(Math.round(v || 0)) + ' ' + cur;
    const start = pd(G.start), end = pd(G.end), today = pd(T);
    const total = Math.round((end - start) / 864e5) + 1;
    const left = Math.max(0, Math.round((end - today) / 864e5) + 1);
    let achieved = Number(G.baseline) || 0;
    for (const [k, m] of Object.entries(D.months)) if (k >= G.start.slice(0, 7) && k <= G.end.slice(0, 7)) achieved += Number(m.actual) || 0;
    const perDay = Math.max(0, G.target - achieved) / Math.max(1, Math.min(left, total));
    const pct = (achieved / G.target * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 });

    const all = days.flatMap((k) => (D.days[k] || {}).tasks || []);
    const done = all.filter((t) => t.done).length;
    const planned = days.filter((k) => ((D.days[k] || {}).tasks || []).length).length;
    const full = days.filter((k) => { const ts = (D.days[k] || {}).tasks || []; return ts.length && ts.every((t) => t.done); }).length;
    const undone = days.flatMap((k) => ((D.days[k] || {}).tasks || []).filter((t) => !t.done).map((t) => [k, t.text]));
    const notes = days.map((k) => [k, ((D.days[k] || {}).note || '').trim()]).filter(([, n]) => n);
    const mk = we.slice(0, 7), M = D.months[mk] || { tasks: [] };
    const mDone = (M.tasks || []).filter((t) => t.done).length;
    const dshort = (k) => fdate(k, { weekday: 'short', day: 'numeric' });
    const period = `du ${fdate(ws, { day: 'numeric', month: 'long' })} au ${fdate(we, { day: 'numeric', month: 'long', year: 'numeric' })}`;
    const monthName = fdate(mk + '-01', { month: 'long' }).replace(/^./, (c) => c.toUpperCase());

    const H = [], Md = [];
    H.push(`<b>📊 Récap de la semaine</b>\n<i>${period}</i>`);
    H.push(`⏳ <b>${left} jours</b> restants · objectif ${escH(G.title)}\n💰 Encaissé : <b>${money(achieved)}</b> (${pct} %)\n🏃 Rythme requis : ${money(perDay)} / jour`);
    H.push(`📅 <b>${escH(monthName)}</b> : objectif ${M.target ? money(M.target) : '—'} · encaissé ${M.actual != null ? money(M.actual) : '—'}\nGrosses tâches : ${mDone}/${(M.tasks || []).length}` +
      (M.tasks || []).map((t) => `\n${t.done ? '✅' : '▫️'} ${escH(t.text)}`).join(''));
    H.push(`✅ Cette semaine : <b>${done}/${all.length}</b> tâches faites · ${full} jour${full > 1 ? 's' : ''} parfait${full > 1 ? 's' : ''} sur ${planned} planifié${planned > 1 ? 's' : ''}`);
    if (undone.length) H.push(`⏸ <b>Pas faites</b>` + undone.slice(0, 12).map(([k, t]) => `\n• ${dshort(k)} : ${escH(t)}`).join('') + (undone.length > 12 ? `\n… et ${undone.length - 12} autres` : ''));
    if (notes.length) H.push(`📝 <b>Notes</b>` + notes.slice(0, 7).map(([k, n]) => `\n• ${dshort(k)} : ${escH(n.slice(0, 200))}`).join(''));
    H.push(`<i>Sauvegarde complète en pièce jointe.</i>`);

    Md.push(`# Récap de la semaine ${period}`, '');
    Md.push(`- **${left} jours** restants — objectif ${G.title}`, `- Encaissé : **${money(achieved)}** (${pct} %)`, `- Rythme requis : ${money(perDay)} / jour`, '');
    Md.push(`## ${monthName}`, `- Objectif : ${M.target ? money(M.target) : '—'} · Encaissé : ${M.actual != null ? money(M.actual) : '—'}`, `- Grosses tâches : ${mDone}/${(M.tasks || []).length}`);
    for (const t of M.tasks || []) Md.push(`  - [${t.done ? 'x' : ' '}] ${t.text}`);
    Md.push('', '## Semaine', `- ${done}/${all.length} tâches faites · ${full} jours parfaits sur ${planned} planifiés`, '');
    for (const k of days) {
      const d = D.days[k] || {};
      if (!(d.tasks || []).length && !d.note) continue;
      Md.push(`### ${fdate(k, { weekday: 'long', day: 'numeric', month: 'long' })}`);
      for (const t of d.tasks || []) Md.push(`- [${t.done ? 'x' : ' '}] ${t.text}`);
      if (d.note) Md.push('', `> ${d.note.replace(/\n/g, '\n> ')}`);
      Md.push('');
    }
    return { html: H.join('\n\n'), md: Md.join('\n') };
  }

  // ---------- Telegram ----------
  const tgConf = () => getS('telegram', null);
  async function tg(method, body, token = (tgConf() || {}).token) {
    if (!token) throw new Error('Telegram non configuré');
    const isForm = body instanceof FormData;
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', body: isForm ? body : JSON.stringify(body || {}),
      headers: isForm ? undefined : { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.description || `HTTP ${r.status}`);
    return j.result;
  }
  // Photo du bot (Bot API 9.4 : setMyProfilePhoto, JPG uniquement)
  async function botPhoto(token) {
    const f = path.join(__dirname, 'app', 'icone', 'avatar-telegram.jpg');
    const fd = new FormData();
    fd.append('photo', JSON.stringify({ type: 'static', photo: 'attach://pic' }));
    fd.append('pic', new Blob([fs.readFileSync(f)], { type: 'image/jpeg' }), 'avatar.jpg');
    await tg('setMyProfilePhoto', fd, token);
    setS('tg_photo', 1);
    return { ok: true };
  }
  async function connect(token) {
    token = String(token || (tgConf() || {}).token || '').trim();
    if (!/^\d+:[\w-]{20,}$/.test(token)) throw new Error("Ce n'est pas un jeton Telegram valide (format 123456:ABC…)");
    const me = await tg('getMe', {}, token);
    const ups = await tg('getUpdates', { limit: 50 }, token);
    const chat = [...ups].reverse().map((u) => (u.message || u.my_chat_member || {}).chat).find((c) => c && c.type === 'private');
    setS('telegram', { token, chatId: chat ? chat.id : null, username: me.username, name: chat ? chat.first_name : null });
    if (!getS('tg_photo', null)) botPhoto(token).catch((e) => log('photo du bot : ' + e.message));
    if (!chat) return { ok: false, needStart: true, username: me.username };
    await tg('sendMessage', { chat_id: chat.id, parse_mode: 'HTML', text: `✅ <b>Objectifs est connecté.</b>\nTu recevras ton récap chaque dimanche à ${WEEKLY_HOUR} h, et ta sauvegarde complète une fois par mois.` });
    errors.telegram = null;
    return { ok: true, username: me.username };
  }
  async function sendTelegram(ws) {
    const c = tgConf();
    if (!c || !c.chatId) return false;
    const { html } = buildRecap(ws);
    await tg('sendMessage', { chat_id: c.chatId, parse_mode: 'HTML', text: html.slice(0, 4000) });
    // sauvegarde complète : une seule fois par mois (avec le premier récap du mois)
    const month = localISO().slice(0, 7);
    if (getS('tg_doc_month', null) === month) return true;
    const f = path.join(os.tmpdir(), `objectifs-${localISO()}.db`);
    copyDb(f);
    const fd = new FormData();
    fd.append('chat_id', String(c.chatId));
    fd.append('document', new Blob([fs.readFileSync(f)]), path.basename(f));
    await tg('sendDocument', fd);
    try { fs.unlinkSync(f); } catch {}
    setS('tg_doc_month', month);
    return true;
  }

  // ---------- hebdo ----------
  function targetWeek(now = new Date()) {
    const monday = addDays(localISO(now), -((now.getDay() + 6) % 7));
    return now.getDay() === WEEKLY_DAY && now.getHours() >= WEEKLY_HOUR ? monday : addDays(monday, -7);
  }
  async function weekly(ws, { force = false } = {}) {
    const { md } = buildRecap(ws);
    if (DIR) {
      try {
        const h = path.join(DIR, 'Hebdo'); fs.mkdirSync(h, { recursive: true });
        fs.writeFileSync(path.join(h, `recap-semaine-du-${ws}.md`), md);
        copyDb(path.join(h, `objectifs-semaine-du-${ws}.db`));
        syncLatest();
      } catch (e) { errors.onedrive = e.message; log('OneDrive hebdo :', e.message); }
    }
    try {
      await sendTelegram(ws);
      errors.telegram = null;
      if (!force) setS('weekly_last', ws);
      log(`récap hebdo envoyé (semaine du ${ws})`);
    } catch (e) { errors.telegram = e.message; log('Telegram :', e.message); throw e; }
  }
  async function tick() {
    if (busy) return;
    const t = targetWeek(), last = getS('weekly_last', null);
    if (!last) { setS('weekly_last', t); return; }
    const od = getS('od_last', null);
    if (!od || localISO(new Date(od)) !== localISO()) syncLatest();
    if (last >= t || Date.now() - lastAttempt < 30 * 60 * 1000) return;
    busy = true; lastAttempt = Date.now();
    try { await weekly(t); } catch {} finally { busy = false; }
  }
  setTimeout(tick, 5000);
  setInterval(tick, 60 * 1000);

  return {
    afterSave, buildRecap,
    status() {
      const c = tgConf();
      return {
        onedrive: { dir: DIR, last: getS('od_last', null), error: errors.onedrive },
        telegram: { configured: !!(c && c.token), connected: !!(c && c.chatId), username: c ? c.username : null, name: c ? c.name : null, error: errors.telegram },
        weeklyLast: getS('weekly_last', null), schedule: `chaque dimanche à ${WEEKLY_HOUR} h`,
      };
    },
    connect, botPhoto: () => botPhoto(),
    disconnect() { db.prepare("DELETE FROM settings WHERE key = 'telegram'").run(); errors.telegram = null; },
    backupNow: () => syncLatest(),
    async sendNow() { const monday = addDays(localISO(), -((new Date().getDay() + 6) % 7)); await weekly(monday, { force: true }); },
  };
};
