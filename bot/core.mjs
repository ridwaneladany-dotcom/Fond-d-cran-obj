// Moteur du bot Telegram « Objectifs ».
// Indépendant de l'endroit où il tourne : sur le PC (server.js, long polling) ou chez Cloudflare (Worker, webhook + cron).
// Il reçoit :
//   api(method, body)      → appel à l'API Telegram
//   store.load()           → { data, state }  (data = même format que /api/data, state = état du bot)
//   store.save(data, state, changed) → enregistre (data seulement si changed)
//   chatId                 → le seul compte autorisé
//   tz                     → fuseau horaire (Europe/Paris)

const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');
const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (s, n) => iso(pd(s) + n * DAY);
const addMonths = (k, n) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const fdate = (s, o) => new Date(pd(s)).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...o });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const nowISO = () => new Date().toISOString();

// heure locale dans le fuseau voulu
export function localNow(tz, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

export const DEFAULT_STATE = { evening: 21, morning: 9, sent: {}, mode: null, pending: null, offset: 0 };

export function createBot({ api, store, chatId, tz = 'Europe/Paris', log = () => {}, clock = () => new Date() }) {
  // ---------- données ----------
  const dayObj = (D, k) => ((D.days ||= {})[k] ||= { note: '', goal: '', tasks: [] });
  const monthObj = (D, k) => { const m = ((D.months ||= {})[k] ||= { target: null, actual: null, review: '', closed: false, tasks: [], objectives: [] }); m.tasks ||= []; m.objectives ||= []; return m; };
  const yearObj = (D, y) => ((D.years ||= {})[y] ||= { target: null, objectives: [], tasks: [] });
  const listOf = (D, scope, key) => ({ day: () => dayObj(D, key).tasks, month: () => monthObj(D, key).tasks, mobj: () => monthObj(D, key).objectives,
    yobj: () => yearObj(D, key).objectives, ytask: () => yearObj(D, key).tasks })[scope]();
  const SCOPE = { day: 'tâche', month: 'grosse tâche du mois', mobj: 'objectif du mois', yobj: "objectif de l'année", ytask: "grosse tâche de l'année" };

  function money(D, v) { return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(v || 0)) + ' ' + (D.goal.currency || '€'); }
  function goalStats(D, T) {
    const G = D.goal, start = pd(G.start), end = pd(G.end), today = pd(T);
    const total = Math.round((end - start) / DAY) + 1, left = Math.max(0, Math.round((end - today) / DAY) + 1);
    const elapsed = Math.max(0, Math.min(total, Math.round((today - start) / DAY)));
    let achieved = Number(G.baseline) || 0;
    for (const [k, m] of Object.entries(D.months || {})) if (k >= G.start.slice(0, 7) && k <= G.end.slice(0, 7)) achieved += Number(m.actual) || 0;
    const expected = G.target * elapsed / total;
    return { total, left, elapsed, achieved, diff: achieved - expected, before: today < start, startsIn: Math.round((start - today) / DAY),
      perDay: Math.max(0, G.target - achieved) / Math.max(1, today < start ? total : left), pace: elapsed ? (achieved - (Number(G.baseline) || 0)) / elapsed : 0 };
  }
  const special = (D, k) => (D.special || []).find((s) => s.md === k.slice(5));
  const relDay = (k, T) => (k === T ? "Aujourd'hui" : k === addDays(T, 1) ? 'Demain' : k === addDays(T, -1) ? 'Hier' : cap(fdate(k, { weekday: 'long' })));

  // ---------- vues (texte + boutons) ----------
  const sorted = (a) => [...a.filter((t) => !t.done), ...a.filter((t) => t.done)];
  function viewDay(D, k, T) {
    const d = (D.days || {})[k] || { tasks: [] }, ts = d.tasks || [], done = ts.filter((t) => t.done).length;
    const sp = special(D, k);
    const full = fdate(k, { weekday: 'long', day: 'numeric', month: 'long' }), rel = relDay(k, T);
    let text = rel === cap(fdate(k, { weekday: 'long' })) ? `<b>📋 ${cap(full)}</b>` : `<b>${k === T ? '☀️' : '📋'} ${rel}</b> · ${full}`;
    if (sp) text += `\n🎂 <b>${esc(sp.label)}</b>`;
    if ((d.goal || '').trim()) text += `\n🎯 ${esc(d.goal)}`;
    text += ts.length ? `\n\n<b>${done} sur ${ts.length}</b> faite${done > 1 ? 's' : ''}${done === ts.length ? ' · bravo 🔥' : ''}\n<i>Touche une tâche pour la cocher.</i>` : '\n\nAucune tâche pour l\'instant.';
    const kb = sorted(ts).map((t) => [{ text: `${t.done ? '✅' : '⬜️'} ${cut(t.text, 56)}`, callback_data: `t:day:${k}:${t.id}` }]);
    const row = [{ text: '➕ Ajouter', callback_data: `a:day:${k}` }];
    if (ts.some((t) => !t.done) && k <= T) row.push({ text: '↪️ Reste → demain', callback_data: `c:${k}` });
    kb.push(row);
    kb.push(k === T ? [{ text: '📋 Demain', callback_data: `v:day:${addDays(T, 1)}` }, { text: '📅 Mois', callback_data: `v:month:${T.slice(0, 7)}` }]
      : [{ text: "☀️ Aujourd'hui", callback_data: `v:day:${T}` }, { text: '📅 Mois', callback_data: `v:month:${k.slice(0, 7)}` }]);
    return { text, kb };
  }
  function viewPlan(D, scope, key, T) {
    const isY = scope === 'year', O = isY ? yearObj(D, key) : monthObj(D, key), G = D.goal;
    const months = isY ? Object.keys(D.months || {}).filter((k) => k.startsWith(key)) : [key];
    const act = months.reduce((s, k) => s + (Number((D.months[k] || {}).actual) || 0), 0);
    const tgt = Number(O.target) || (isY ? months.reduce((s, k) => s + (Number((D.months[k] || {}).target) || 0), 0) : 0);
    const rs = G.start.slice(0, 7), re = G.end.slice(0, 7);
    const idx = isY ? `Année ${+key - +G.start.slice(0, 4) + 1} sur ${+G.end.slice(0, 4) - +G.start.slice(0, 4) + 1}`
      : `Mois ${(+key.slice(0, 4) - +rs.slice(0, 4)) * 12 + (+key.slice(5) - +rs.slice(5)) + 1} sur ${(+re.slice(0, 4) - +rs.slice(0, 4)) * 12 + (+re.slice(5) - +rs.slice(5)) + 1}`;
    const name = isY ? key : cap(fdate(key + '-01', { month: 'long', year: 'numeric' }));
    const od = O.objectives.filter((t) => t.done).length, td = O.tasks.filter((t) => t.done).length;
    let text = `<b>${isY ? '🏁' : '📅'} ${name}</b> · ${idx}\n💰 ${money(D, act)}${tgt ? ` sur ${money(D, tgt)} (${Math.round(act / tgt * 100)} %)` : ' encaissés'}`;
    text += `\n\n<b>Objectifs</b> ${O.objectives.length ? `${od}/${O.objectives.length}` : '— aucun'}\n<b>Grosses tâches</b> ${O.tasks.length ? `${td}/${O.tasks.length}` : '— aucune'}\n<i>Touche une ligne pour la cocher.</i>`;
    const os = isY ? 'yobj' : 'mobj', tsc = isY ? 'ytask' : 'month';
    const kb = [
      ...sorted(O.objectives).map((t) => [{ text: `${t.done ? '🏆' : '◻️'} ${cut(t.text, 56)}`, callback_data: `t:${os}:${key}:${t.id}` }]),
      ...sorted(O.tasks).map((t) => [{ text: `${t.done ? '✅' : '⬜️'} ${cut(t.text, 56)}`, callback_data: `t:${tsc}:${key}:${t.id}` }]),
      [{ text: '➕ Objectif', callback_data: `a:${os}:${key}` }, { text: '➕ Grosse tâche', callback_data: `a:${tsc}:${key}` }],
      [{ text: '🎯 Montant visé', callback_data: `n:${isY ? 'ytarget' : 'mtarget'}:${key}` }, ...(isY ? [{ text: '📅 Ce mois', callback_data: `v:month:${T.slice(0, 7)}` }] : [{ text: '💶 Encaissé', callback_data: `n:mactual:${key}` }, { text: '🏁 Année', callback_data: `v:year:${key.slice(0, 4)}` }])],
    ];
    return { text, kb };
  }
  function viewMoney(D, T) {
    const s = goalStats(D, T), G = D.goal, mk = s.before ? G.start.slice(0, 7) : T.slice(0, 7), M = (D.months || {})[mk] || {};
    let text = `<b>💰 Ton argent</b>\n${money(D, s.achieved)} sur ${money(D, G.target)} · <b>${(s.achieved / G.target * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %</b>`;
    if (s.before) text += `\n\n🚀 Départ dans <b>${s.startsIn} jour${s.startsIn > 1 ? 's' : ''}</b>\nNécessaire : ${money(D, s.perDay)} / jour`;
    else text += `\n\n${s.diff >= 0 ? '🟢 <b>' + money(D, s.diff) + "</b> d'avance" : '🔴 <b>' + money(D, -s.diff) + '</b> de retard'} sur le rythme\n🏃 Ton rythme : ${money(D, s.pace)} / jour\n🎯 Nécessaire : ${money(D, s.perDay)} / jour`;
    text += `\n\n📅 <b>${cap(fdate(mk + '-01', { month: 'long' }))}</b> : ${M.actual != null ? money(D, M.actual) : '0 €'}${M.target ? ` sur ${money(D, M.target)}` : ''}`;
    return { text, kb: [[{ text: '➕ Ajouter un encaissement', callback_data: `n:madd:${mk}` }], [{ text: '✏️ Corriger le total du mois', callback_data: `n:mactual:${mk}` }]] };
  }
  const HELP = `<b>👋 Objectifs</b> — ton bot

/jour — tes tâches du jour, à cocher
/demain — prépare demain
/mois — le plan du mois
/annee — le plan de l'année
/argent — où tu en es, ajouter un encaissement
/rappel — changer l'heure du rappel du soir

✍️ <b>Écris simplement un message</b> pour ajouter une tâche (une par ligne) : je te demande où la ranger.

Tout ce que tu fais ici apparaît dans l'app et sur ton fond d'écran.`;

  // ---------- envoi ----------
  const send = (text, kb) => api('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
  const show = (v) => send(v.text, v.kb);
  async function edit(msg, v) {
    try { await api('editMessageText', { chat_id: chatId, message_id: msg.message_id, text: v.text, parse_mode: 'HTML', reply_markup: { inline_keyboard: v.kb } }); }
    catch (e) { if (!/not modified/i.test(e.message)) throw e; }
  }
  const viewFor = (D, scope, key, T) => (scope === 'day' ? viewDay(D, key, T) : ['month', 'mobj'].includes(scope) ? viewPlan(D, 'month', key, T) : viewPlan(D, 'year', key, T));
  const ask = async (state, mode, text) => { state.mode = { ...mode, at: Date.now() }; await send(text); };

  // ---------- messages reçus ----------
  async function handleUpdate(u) {
    const msg = u.message || (u.callback_query || {}).message, from = u.message ? u.message.chat : (u.callback_query || {}).from;
    if (!msg || !from || String(from.id) !== String(chatId)) return; // bot privé : on ignore les autres comptes
    const { data: D, state } = await store.load();
    const T = localNow(tz, clock()).date;
    let changed = false;
    try {
      if (u.callback_query) changed = await onButton(u.callback_query, D, state, T);
      else if (typeof msg.text === 'string') changed = await onText(msg.text.trim(), D, state, T);
    } finally { await store.save(D, state, changed); }
  }

  async function onText(text, D, state, T) {
    const cmd = (text.match(/^\/(\w+)/) || [])[1];
    if (cmd) state.mode = null;
    switch (cmd) {
      case 'start': case 'aide': case 'help': await send(HELP); return false;
      case 'jour': await show(viewDay(D, T, T)); return false;
      case 'demain': await show(viewDay(D, addDays(T, 1), T)); await ask(state, { kind: 'add', scope: 'day', key: addDays(T, 1) }, '✍️ Écris les tâches de demain, une par ligne.'); return false;
      case 'mois': await show(viewPlan(D, 'month', T.slice(0, 7), T)); return false;
      case 'annee': case 'année': await show(viewPlan(D, 'year', T.slice(0, 4), T)); return false;
      case 'argent': await show(viewMoney(D, T)); return false;
      case 'rappel': {
        const h = Number((text.match(/\d+/) || [])[0]);
        if (h >= 18 && h <= 23) { state.evening = h; await send(`⏰ C'est noté : rappel du soir à <b>${h} h</b>.`); return false; }
        await send(`⏰ Ton rappel du soir est à <b>${state.evening} h</b>. Choisis une heure :`, [[20, 21, 22, 23].map((x) => ({ text: `${x} h`, callback_data: `h:${x}` }))]);
        return false;
      }
    }
    if (cmd) { await send('Je ne connais pas cette commande. /aide pour la liste.'); return false; }

    // réponse attendue ?
    const m = state.mode && Date.now() - state.mode.at < 6 * 3600e3 ? state.mode : null;
    if (m && m.kind === 'num' && /\d/.test(text)) {
      const v = Number(text.replace(/[\s €]/g, '').replace(',', '.').replace(/k$/i, '000'));
      if (!isFinite(v) || v < 0 || !text.trim()) { state.mode = null; return onText(text, D, state, T); } // pas un montant : traité comme un message normal
      const M = m.field.startsWith('m') ? monthObj(D, m.key) : null;
      if (m.field === 'madd') M.actual = (Number(M.actual) || 0) + v;
      if (m.field === 'mactual') M.actual = v;
      if (m.field === 'mtarget') M.target = v;
      if (m.field === 'ytarget') yearObj(D, m.key).target = v;
      state.mode = null;
      await send(`✅ ${m.field === 'madd' ? `+${money(D, v)} ajoutés` : 'Enregistré'}.`);
      await show(m.field === 'ytarget' ? viewPlan(D, 'year', m.key, T) : m.field === 'mtarget' ? viewPlan(D, 'month', m.key, T) : viewMoney(D, T));
      return true;
    }
    const lines = text.split('\n').map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
    if (!lines.length) return false;
    if (m && m.kind === 'add') {
      listOf(D, m.scope, m.key).push(...lines.map((t) => ({ id: uid(), text: t, done: false, createdAt: nowISO() })));
      await send(`✅ ${lines.length > 1 ? lines.length + ' ajoutées' : 'Ajoutée'} · <i>tu peux continuer à écrire, ou /jour</i>`);
      await show(viewFor(D, m.scope, m.key, T));
      return true;
    }
    // sans contexte : on demande où ranger
    state.pending = lines;
    await send(`📥 ${lines.length > 1 ? `<b>${lines.length} lignes</b>` : `« ${esc(cut(lines[0], 80))} »`} — je range où ?`, [
      [{ text: "☀️ Aujourd'hui", callback_data: 'p:day:0' }, { text: '📋 Demain', callback_data: 'p:day:1' }],
      [{ text: '📅 Grosse tâche du mois', callback_data: 'p:month' }, { text: '◻️ Objectif du mois', callback_data: 'p:mobj' }],
      [{ text: "🏁 Objectif de l'année", callback_data: 'p:yobj' }, { text: '✖️ Annuler', callback_data: 'p:x' }],
    ]);
    return false;
  }

  async function onButton(q, D, state, T) {
    const [a, s, k, id] = q.data.split(':'), msg = q.message;
    const ok = (text) => api('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {});
    if (a === 't') { // cocher / décocher
      const t = listOf(D, s, k).find((x) => x.id === id);
      if (!t) { await ok('Introuvable (supprimée dans l\'app ?)'); await edit(msg, viewFor(D, s, k, T)); return false; }
      t.done = !t.done; t.doneAt = t.done ? nowISO() : null;
      const v = viewFor(D, s, k, T);
      const allDone = s === 'day' && dayObj(D, k).tasks.every((x) => x.done);
      await ok(t.done ? (allDone ? '🔥 Tout est fait !' : '✅ Fait') : '↩️ Décochée');
      await edit(msg, v);
      return true;
    }
    if (a === 'v') { await ok(); await show(s === 'day' ? viewDay(D, k, T) : viewPlan(D, s, k, T)); return false; }
    if (a === 'a') { await ok(); await ask(state, { kind: 'add', scope: s, key: k }, `✍️ Écris ${s === 'day' ? `les tâches (${relDay(k, T).toLowerCase()})` : `tes ${SCOPE[s]}s`}, une par ligne.`); return false; }
    if (a === 'n') {
      await ok();
      const q2 = { madd: 'Combien as-tu encaissé ? (ex. <b>2500</b>)', mactual: `Quel est le total encaissé en ${fdate(k + '-01', { month: 'long' })} ?`, mtarget: `Quel montant vises-tu en ${fdate(k + '-01', { month: 'long' })} ?`, ytarget: `Quel montant vises-tu en ${k} ?` }[s];
      await ask(state, { kind: 'num', field: s, key: k }, '💶 ' + q2);
      return false;
    }
    if (a === 'c') { // reporter le reste à demain
      const d = dayObj(D, s), und = d.tasks.filter((x) => !x.done);
      d.tasks = d.tasks.filter((x) => x.done); dayObj(D, addDays(s, 1)).tasks.push(...und);
      await ok(`↪️ ${und.length} reportée${und.length > 1 ? 's' : ''} à demain`);
      await edit(msg, viewDay(D, s, T));
      return und.length > 0;
    }
    if (a === 'h') { state.evening = Number(s); await ok(); await edit(msg, { text: `⏰ Rappel du soir à <b>${s} h</b>.`, kb: [] }); return false; }
    if (a === 'p') { // ranger un message libre
      const lines = state.pending || []; state.pending = null;
      if (s === 'x' || !lines.length) { await ok('Annulé'); await edit(msg, { text: '✖️ Annulé.', kb: [] }); return false; }
      const key = s === 'day' ? addDays(T, Number(k)) : s === 'yobj' ? T.slice(0, 4) : T.slice(0, 7);
      listOf(D, s, key).push(...lines.map((t) => ({ id: uid(), text: t, done: false, createdAt: nowISO() })));
      await ok('✅ Ajouté');
      await edit(msg, { text: `✅ ${lines.length > 1 ? lines.length + ' ajoutées' : 'Ajoutée'} : ${s === 'day' ? relDay(key, T).toLowerCase() : SCOPE[s]}.`, kb: [] });
      await show(viewFor(D, s, key, T));
      return true;
    }
    await ok();
    return false;
  }

  // ---------- rappels (appelé chaque minute) ----------
  async function tick() {
    const { data: D, state } = await store.load();
    const { date: T, hour } = localNow(tz, clock());
    const sent = (state.sent ||= {});
    const once = async (key, fn) => { if (sent[key]) return; sent[key] = 1; await fn(); };
    const G = D.goal, inRange = T >= G.start && T <= G.end, sp = special(D, T);
    const tomorrow = addDays(T, 1), lastOfMonth = tomorrow.slice(0, 7) !== T.slice(0, 7), lastOfYear = T.slice(5) === '12-31';
    try {
      // matin : anniversaire, début de mois / d'année
      if (hour >= (state.morning ?? 9) && hour < 20) {
        if (sp) await once(`bday:${T}`, async () => {
          const last = `${+T.slice(0, 4) - 1}-${sp.md}`, from = last > G.start ? last : G.start;
          let held = 0, money_ = 0;
          for (let d = from; d < T; d = addDays(d, 1)) { const ts = ((D.days || {})[d] || {}).tasks || []; if (ts.length && ts.every((t) => t.done)) held++; }
          for (const [mk, m] of Object.entries(D.months || {})) if (mk >= from.slice(0, 7) && mk <= T.slice(0, 7)) money_ += Number(m.actual) || 0;
          await send(`🎉🎂 <b>Joyeux anniversaire !</b> 🎂🎉\n\n${from < T ? `Depuis ${from === last ? 'ton dernier anniversaire' : 'le départ'} :\n💰 <b>${money(D, money_)}</b> encaissés\n🔥 <b>${held}</b> jour${held > 1 ? 's' : ''} où tout était fait\n\n` : ''}Profite de ta journée. Demain, on repart. 🚀`);
        });
        if (inRange && T.slice(5) === '01-01') await once(`year:${T.slice(0, 4)}`, async () => {
          await send(`🏁 <b>Bienvenue en ${T.slice(0, 4)} !</b>\nPose le plan de l'année : tes objectifs (voiture, salle, voyage…), tes grosses tâches et le montant visé.`);
          await show(viewPlan(D, 'year', T.slice(0, 4), T));
        });
        if (inRange && T.slice(8) === '01') await once(`month:${T.slice(0, 7)}`, async () => {
          await send(`📅 <b>Nouveau mois : ${fdate(T, { month: 'long' })}.</b>\nÉcris tes objectifs et tes grosses tâches du mois, et le montant visé.`);
          await show(viewPlan(D, 'month', T.slice(0, 7), T));
          await ask(state, { kind: 'add', scope: 'mobj', key: T.slice(0, 7) }, '✍️ Commence par tes <b>objectifs du mois</b>, un par ligne.');
        });
      }
      // soir : bilan du jour, préparer demain, fin de mois / d'année
      if (hour >= (state.evening ?? 21) && hour <= 23) {
        await once(`evening:${T}`, async () => {
          const ts = ((D.days || {})[T] || {}).tasks || [];
          if (ts.length) { await send(`🌙 <b>Bilan de ta journée</b>\nCoche ce que tu as fait, et reporte le reste si besoin.`); await show(viewDay(D, T, T)); }
          const tm = ((D.days || {})[tomorrow] || {}).tasks || [];
          if (tm.length) await show(viewDay(D, tomorrow, T));
          await ask(state, { kind: 'add', scope: 'day', key: tomorrow }, tm.length ? '✍️ Tu veux ajouter autre chose pour demain ? Écris-le, une tâche par ligne.' : `📝 <b>Prépare demain</b> (${fdate(tomorrow, { weekday: 'long', day: 'numeric', month: 'long' })}) : écris tes tâches, une par ligne.`);
        });
        if (inRange && lastOfMonth) await once(`monthend:${T.slice(0, 7)}`, async () => {
          await send(`📊 <b>Fin de ${fdate(T, { month: 'long' })}</b> — c'est l'heure du bilan.\nCoche les objectifs et grosses tâches atteints.`);
          await show(viewPlan(D, 'month', T.slice(0, 7), T));
          await ask(state, { kind: 'num', field: 'mactual', key: T.slice(0, 7) }, `💶 Combien as-tu encaissé au total en ${fdate(T, { month: 'long' })} ? Réponds avec le montant.`);
        });
        if (inRange && lastOfYear) await once(`yearend:${T.slice(0, 4)}`, async () => {
          await send(`🏁 <b>Dernier jour de ${T.slice(0, 4)}.</b> Voici ton année :`);
          await show(viewPlan(D, 'year', T.slice(0, 4), T));
        });
      }
    } finally {
      for (const k of Object.keys(sent)) if (!k.includes(T.slice(0, 4)) && !k.includes(String(+T.slice(0, 4) - 1))) delete sent[k];
      await store.save(D, state, false);
    }
  }

  const COMMANDS = [
    { command: 'jour', description: "Tes tâches du jour" }, { command: 'demain', description: 'Préparer demain' },
    { command: 'mois', description: 'Le plan du mois' }, { command: 'annee', description: "Le plan de l'année" },
    { command: 'argent', description: 'Où tu en es' }, { command: 'rappel', description: "Heure du rappel du soir" }, { command: 'aide', description: 'Ce que je sais faire' },
  ];
  return { handleUpdate, tick, setup: () => api('setMyCommands', { commands: COMMANDS }) };
}
