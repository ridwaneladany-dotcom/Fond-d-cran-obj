// Socle commun des 5 prototypes : données d'exemple (mi-parcours, décembre 2027), calculs, calendrier à points.
(function () {
  const DAY = 864e5;
  const pd = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const q = new URLSearchParams(location.search);
  const T = q.get('date') || '2027-12-10';

  // ---------- données d'exemple ----------
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const G = { title: '1 000 000 €', target: 1000000, currency: '€', start: '2027-01-01', end: '2028-12-31', motto: 'Get to work.' };
  const special = [{ md: '02-01', label: 'Mon anniversaire' }];
  const curM = T.slice(0, 7), dom = Number(T.slice(8, 10));
  const targets = { 2027: [20, 25, 30, 30, 35, 35, 35, 40, 40, 45, 45, 50], 2028: [45, 45, 50, 50, 55, 55, 55, 60, 60, 60, 65, 70] };
  const months = {};
  for (const y of [2027, 2028]) targets[y].forEach((t, i) => {
    const k = `${y}-${String(i + 1).padStart(2, '0')}`;
    months[k] = { target: t * 1000, actual: k < curM ? Math.round(t * 1000 * (1.02 + rnd() * 0.22) / 100) * 100 : k === curM ? Math.round(t * 1000 * dom / 31 * 0.85 / 100) * 100 : null, objectives: [], tasks: [] };
  });
  const years = {
    2027: { target: 450000,
      objectives: [{ text: 'Acheter une Mercedes Classe C', done: false }, { text: 'Développé couché : 110 kg', done: true }, { text: "50 000 € d'épargne de sécurité", done: true }, { text: 'Deux semaines au Japon', done: false }],
      tasks: [{ text: 'Signer 40 clients récurrents', done: true }, { text: "Lancer l'offre premium", done: true }, { text: 'Publier 100 vidéos YouTube', done: false }, { text: 'Prospecter 500 entreprises', done: true }, { text: 'Recruter 2 personnes clés', done: false }, { text: "Automatiser l'acquisition", done: true }] },
    2028: { target: 570000, objectives: [{ text: 'Atteindre le million', done: false }, { text: 'Acheter un appartement', done: false }], tasks: [{ text: 'Passer à 100 clients récurrents', done: false }, { text: 'Lancer le SaaS', done: false }] },
  };
  if (months[curM]) {
    months[curM].objectives = [{ text: 'Commander la Mercedes', done: false }, { text: '12 séances de salle', done: false }];
    months[curM].tasks = [{ text: 'Signer 5 nouveaux clients', done: false }, { text: 'Préparer le plan 2028', done: false }, { text: 'Tourner 6 vidéos', done: true }, { text: 'Relancer les 20 devis ouverts', done: false }, { text: 'Bilan annuel avec l\'expert-comptable', done: true }];
  }
  const days = {};
  for (let t = pd(G.start); t < pd(T); t += DAY) {
    const r0 = rnd(); if (r0 < .06) continue;
    const n = 3 + Math.floor(rnd() * 3), r = rnd(), d = r < .62 ? n : r < .92 ? Math.ceil(n / 2) : 0;
    days[iso(t)] = { tasks: Array.from({ length: n }, (_, j) => ({ text: 'x', done: j < d })) };
  }
  days[T] = { tasks: [
    { text: 'Appeler les 5 prospects chauds', done: true },
    { text: 'Finaliser la proposition pour Studio K : périmètre, planning et tarif', done: false },
    { text: 'Monter la vidéo « Mon année 2027 »', done: false },
    { text: 'Envoyer les 3 devis en attente', done: false },
    { text: 'Salle : séance pectoraux', done: false },
    { text: 'Point compta de décembre', done: true } ] };

  // ---------- calculs ----------
  const today = pd(T), start = pd(G.start), end = pd(G.end);
  const totalDays = Math.round((end - start) / DAY) + 1;
  const daysLeft = Math.max(0, Math.round((end - today) / DAY) + 1);
  const elapsed = clamp(Math.round((today - start) / DAY), 0, totalDays);
  const timePct = elapsed / totalDays;
  const monthsRange = Object.keys(months).sort();
  const achieved = monthsRange.reduce((s, k) => s + (Number(months[k].actual) || 0), 0);
  const target = G.target;
  const expected = target * timePct;
  const perDay = Math.max(0, target - achieved) / (daysLeft || 1);

  const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const fmt = {
    money: (v) => nf.format(Math.round(v)) + ' €',
    num: (v) => nf.format(Math.round(v)),
    compact: (v) => v >= 1e6 ? (v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' M€' : v >= 1e4 ? Math.round(v / 1e3) + ' k€' : nf.format(Math.round(v)) + ' €',
    pct: (v, d = 0) => (v * 100).toLocaleString('fr-FR', { maximumFractionDigits: d }) + ' %',
    date: (s, o) => new Date(pd(s)).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...o }),
    cap: (s) => s.charAt(0).toUpperCase() + s.slice(1),
    esc: (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  };

  const yk = T.slice(0, 4), Y = years[yk] || { objectives: [], tasks: [] };
  const yAct = monthsRange.filter((k) => k.startsWith(yk)).reduce((s, k) => s + (Number(months[k].actual) || 0), 0);
  const M = months[curM] || { objectives: [], tasks: [] };
  const nd = new Date(Date.UTC(+curM.slice(0, 4), +curM.slice(5, 7), 0)).getUTCDate();
  const sp = special.find((s) => s.md === T.slice(5));

  // série cumulée (fin de chaque mois écoulé + aujourd'hui), en fraction de la période
  const series = [{ f: 0, v: 0 }]; let cum = 0;
  for (const k of monthsRange) {
    if (k > curM) break;
    cum += Number(months[k].actual) || 0;
    const last = k === curM ? today : Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0);
    series.push({ f: (last - start) / (end - start), v: cum });
  }

  const P = {
    T, G, D: { goal: G, special, months, years, days }, fmt, DAY, pd, iso,
    s: { daysLeft, elapsed, totalDays, timePct, achieved, target, pct: achieved / target, expected, diff: achieved - expected, perDay, before: today < start },
    year: { key: yk, idx: +yk - 2026, n: 2, target: Y.target, act: yAct, objectives: Y.objectives, tasks: Y.tasks, daysLeft: Math.round((Date.UTC(+yk, 11, 31) - today) / DAY) + 1 },
    month: { key: curM, name: fmt.date(curM + '-01', { month: 'long' }), Name: fmt.cap(fmt.date(curM + '-01', { month: 'long' })), idx: monthsRange.indexOf(curM) + 1, n: monthsRange.length, target: M.target, act: Number(M.actual) || 0, objectives: M.objectives, tasks: M.tasks, daysLeft: nd - dom + 1 },
    today: { label: fmt.cap(fmt.date(T, { weekday: 'long', day: 'numeric', month: 'long' })), tasks: days[T].tasks, special: sp },
    series,
  };

  const sorted = (a) => [...a.filter((t) => !t.done), ...a.filter((t) => t.done)];
  P.count = (a) => `${a.filter((t) => t.done).length}/${a.length}`;
  P.items = (arr, kind = 'task', cls = '') => `<ul class="pl ${kind} ${cls}">${sorted(arr).map((it) => `<li class="${it.done ? 'done' : ''}"><i class="mk"></i><span class="t">${fmt.esc(it.text)}</span></li>`).join('')}</ul><div class="pmore"></div>`;

  // retire les dernières lignes des listes trop longues pour leur conteneur
  P.fit = (el) => {
    const lists = [...el.querySelectorAll('ul.pl')], vis = (u) => u.querySelectorAll('li:not([hidden])');
    const hid = new Map(lists.map((u) => [u, 0])); let g = 80;
    while (el.scrollHeight > el.clientHeight + 1 && g--) {
      const cand = lists.filter((x) => vis(x).length > 1), pool = cand.some((x) => !x.classList.contains('keep')) ? cand.filter((x) => !x.classList.contains('keep')) : cand;
      const u = pool.sort((a, b) => vis(b).length - vis(a).length)[0];
      if (!u) break;
      const v = vis(u); v[v.length - 1].hidden = true;
      const h = hid.get(u) + 1; hid.set(u, h);
      u.nextElementSibling.textContent = `+ ${h} autre${h > 1 ? 's' : ''}`;
    }
  };

  // statut d'un jour pour le calendrier
  P.status = (t) => {
    const k = iso(t);
    if (t === today) return 'today';
    if (t > today) return 'future';
    const ts = (days[k] || {}).tasks || [];
    if (!ts.length) return 'past';
    const r = ts.filter((x) => x.done).length / ts.length;
    return r === 1 ? 'full' : r > 0 ? 'partial' : 'none';
  };
  P.isSpecial = (t) => special.some((s) => s.md === iso(t).slice(5));

  // calendrier à points. mode 'stack' (une ligne par année) ou 'strip' (les 2 ans à la suite)
  P.calendar = (o = {}) => {
    const c = Object.assign({ future: 'rgba(255,255,255,.9)', past: 'rgba(255,255,255,.32)', full: '#30d158', partial: '#ff9f0a', none: '#ff453a', special: '#ff375f', today: '#ffb340', label: 'rgba(235,235,245,.42)', year: 'rgba(235,235,245,.7)' }, o.c || {});
    const CX = o.CX || 17.6, CY = o.CY || 15.6, R = o.R || 5.3, fs = o.fs || 11.5;
    const MONTHS = o.initials ? ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'] : ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
    let svg = '', w = 0, h = 0;
    const dot = (t, cx, cy) => {
      const st = P.status(t), spc = P.isSpecial(t);
      if (st === 'today') return `<circle cx="${cx}" cy="${cy}" r="${R + R * .9}" fill="${spc ? c.special : c.today}" opacity=".22"/><circle cx="${cx}" cy="${cy}" r="${R * 1.2}" fill="${spc ? c.special : c.today}"/>`;
      if (spc) return `<circle cx="${cx}" cy="${cy}" r="${R + R * .55}" fill="none" stroke="${c.special}" stroke-width="${R * .28}"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="${c.special}"/>`;
      return `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${c[st]}"/>`;
    };
    if (o.mode === 'strip') {
      const TOP = o.months === false ? 0 : fs + 10;
      const origin = start - ((new Date(start).getUTCDay() + 6) % 7) * DAY;
      for (let y = +G.start.slice(0, 4); y <= +G.end.slice(0, 4); y++) for (let mo = 0; mo < 12; mo++) {
        const f = Date.UTC(y, mo, 1); if (f < start || f > end || o.months === false) continue;
        const x = Math.floor((f - origin) / DAY / 7) * CX;
        svg += mo === 0
          ? `<text x="${x}" y="${fs}" font-size="${fs}" font-weight="700" fill="${c.year}">${y}</text>`
          : (o.initials ? `<text x="${x + R}" y="${fs}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${c.label}">${MONTHS[mo]}</text>` : `<text x="${x}" y="${fs}" font-size="${fs}" font-weight="600" fill="${c.label}">${MONTHS[mo]}</text>`);
      }
      for (let t = start; t <= end; t += DAY) {
        const col = Math.floor((t - origin) / DAY / 7), row = (new Date(t).getUTCDay() + 6) % 7;
        const cx = col * CX + R, cy = TOP + row * CY + R;
        w = Math.max(w, cx + R + 2); h = Math.max(h, cy + R + 2);
        svg += dot(t, cx, cy);
      }
    } else {
      const LW = o.LW ?? 52, TOP = fs + 7, GAP = o.gap ?? 16; let y0 = 0;
      for (let y = +G.start.slice(0, 4); y <= +G.end.slice(0, 4); y++) {
        const jan1 = Date.UTC(y, 0, 1), origin = jan1 - ((new Date(jan1).getUTCDay() + 6) % 7) * DAY;
        const bs = Math.max(start, jan1), be = Math.min(end, Date.UTC(y, 11, 31));
        if (LW) svg += `<text x="0" y="${y0 + TOP + 3 * CY + R + 5}" font-size="${o.yfs || 15}" font-weight="600" fill="${c.year}">${y}</text>`;
        for (let mo = 0; mo < 12; mo++) {
          const f = Date.UTC(y, mo, 1); if (f < bs || f > be) continue;
          const x = LW + Math.floor((f - origin) / DAY / 7) * CX;
          svg += o.initials ? `<text x="${x + R}" y="${y0 + fs}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${c.label}">${MONTHS[mo]}</text>` : `<text x="${x}" y="${y0 + fs}" font-size="${fs}" font-weight="600" fill="${c.label}">${MONTHS[mo]}</text>`;
        }
        for (let t = bs; t <= be; t += DAY) {
          const col = Math.floor((t - origin) / DAY / 7), row = (new Date(t).getUTCDay() + 6) % 7;
          const cx = LW + col * CX + R, cy = y0 + TOP + row * CY + R;
          w = Math.max(w, cx + R + 2);
          svg += dot(t, cx, cy);
        }
        y0 += TOP + 7 * CY + GAP;
      }
      h = y0 - GAP + 2;
    }
    const k = Math.min(o.maxScale || 1, (o.maxW || w) / w, (o.maxH || h) / h);
    return `<svg class="cal" width="${(w * k).toFixed(1)}" height="${(h * k).toFixed(1)}" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" font-family="Segoe UI Variable Text, Segoe UI, sans-serif">${svg}</svg>`;
  };

  // anneau (arc de progression)
  P.ring = (cx, cy, r, sw, frac, color, track = .18) => {
    frac = clamp(frac, 0, .9999);
    const a = -Math.PI / 2 + frac * 2 * Math.PI, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-opacity="${track}" stroke-width="${sw}"/>` +
      (frac > 0 ? `<path d="M ${cx} ${cy - r} A ${r} ${r} 0 ${frac > .5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/>` : '');
  };

  // courbe cumulée : chemins SVG dans une boîte w×h
  P.curve = (w, h, pad = 6) => {
    const X = (f) => pad + f * (w - 2 * pad), Yv = (v) => h - pad - (v / target) * (h - 2 * pad);
    const pts = series.map((p) => [X(p.f), Yv(p.v)]);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const last = pts[pts.length - 1];
    return { line, area: `${line} L ${last[0].toFixed(1)} ${Yv(0)} L ${pts[0][0]} ${Yv(0)} Z`, last, x0: X(0), x1: X(1), y0: Yv(0), y1: Yv(target), exp: [X(timePct), Yv(expected)] };
  };

  // mise à l'échelle de la scène 1920×1080
  P.stage = () => {
    const st = document.getElementById('stage'), W = innerWidth, H = innerHeight, sc = Math.min(W / 1920, H / 1080);
    st.style.transform = `scale(${sc})`; st.style.left = (W - 1920 * sc) / 2 + 'px'; st.style.top = (H - 1080 * sc) / 2 + 'px';
  };
  P.grain = (o = .08) => `<svg style="position:absolute;inset:0;opacity:${o};mix-blend-mode:overlay;pointer-events:none" width="1920" height="1080"><filter id="nz"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1 0"/></filter><rect width="100%" height="100%" filter="url(#nz)"/></svg>`;

  const css = document.createElement('style');
  css.textContent = `* { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { overflow: hidden; background: #000; }
    body { font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; color: #fff; -webkit-font-smoothing: antialiased; }
    #stage { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; overflow: hidden; }
    .d { font-family: "Segoe UI Variable Display", "Segoe UI", sans-serif; }
    .tnum { font-variant-numeric: tabular-nums; }
    ul.pl { list-style: none; } ul.pl li[hidden] { display: none; } .pmore:empty { display: none; }
    svg.cal { display: block; }`;
  document.head.appendChild(css);
  window.P = P;
})();
