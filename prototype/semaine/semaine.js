// Prototype : copie du code du vrai fond (wallpaper/template.html).
(function () {
  const W = 1920, H = 1080;
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

  // ---------- les 7 jours ----------
  // energy : 1 = plis serrés, contraste fort (on attaque) · 0.3 = vagues lentes et douces (on souffle)
  const JOURS = {
    lundi:    { nom: 'Lundi · Incandescence', energy: 1.0,  bg: '#090103', glow: ['#ff2a12', '#ff8a1f'], pal: ['#2a0306', '#9e0d1c', '#ff3b1f', '#ff9a2e', '#ffe2a6'] },
    mardi:    { nom: 'Mardi · Braise',        energy: .88,  bg: '#0a0207', glow: ['#ff2d6f', '#ff7a45'], pal: ['#26031a', '#8f0f4f', '#ff2f6a', '#ff8a5c', '#ffd8c2'] },
    mercredi: { nom: 'Mercredi · Focus',      energy: .78,  bg: '#06030f', glow: ['#7a3cff', '#d14dff'], pal: ['#12052e', '#4a1db5', '#8b4dff', '#d77bff', '#f6dcff'] },
    jeudi:    { nom: 'Jeudi · Cobalt',        energy: .78,  bg: '#01040d', glow: ['#1652ff', '#21c7ff'], pal: ['#020b2c', '#0b3fb5', '#1f7bff', '#52d4ff', '#dcf7ff'] },
    vendredi: { nom: 'Vendredi · Or',         energy: .9,   bg: '#080400', glow: ['#ff9f0a', '#ffcf5a'], pal: ['#170900', '#7a3a00', '#e38b00', '#ffc84a', '#fff3c9'] },
    samedi:   { nom: 'Samedi · Lagon',        energy: .45,  bg: '#010807', glow: ['#14b8a0', '#5fe3ff'], pal: ['#021613', '#0a5550', '#17ab98', '#7ce6cc', '#eafff8'] },
    anniv:    { nom: 'Anniversaire · Fête',   energy: .8,   bg: '#0a0208', glow: ['#ff375f', '#ffb340'], pal: ['#2a0418', '#a3124f', '#ff375f', '#ffb340', '#ffe6ee'] },
    dimanche: { nom: 'Dimanche · Aube',       energy: .32,  bg: '#07050c', glow: ['#9b6bd6', '#ff9f8a'], pal: ['#110b22', '#4a3878', '#b783cf', '#ffae9e', '#fff0e8'] },
  };
  const NOMS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const fete = document.getElementById('stage').classList.contains('bday');
  const JOUR = window.JOUR || (fete ? 'anniv' : NOMS[new Date((window.TODAY || '') + 'T12:00:00').getDay()] || 'lundi');
  const J = JOURS[JOUR] || JOURS.lundi, E = J.energy;
  const PAL = J.pal.map(hex);
  const pal = (t) => {
    t = clamp(t) * (PAL.length - 1); const i = Math.min(PAL.length - 2, Math.floor(t)), f = t - i, a = PAL[i], b = PAL[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };

  // ---------- rubans de « verre » qui déferlent ----------
  // Chaque ruban suit une courbe diagonale ; sa section est éclairée comme un tube aplati qui se tord (twist),
  // ce qui donne les reflets mobiles façon vague de verre.
  function rubans(seed, n, back) {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const out = [];
    for (let i = 0; i < n; i++) {
      const k = 0.6 + 0.8 * E;
      out.push({
        y0: 560 + (i - (n - 1) / 2) * (back ? 260 : 170) + (rnd() - .5) * 80,
        slope: -0.42 - rnd() * 0.16,
        amp: (60 + 90 * E) * (0.7 + rnd() * .6), w: (0.0026 + 0.002 * E * rnd()) * k, ph: rnd() * 6.28,
        amp2: 30 * E * rnd(), w2: 0.0071 * k, ph2: rnd() * 6.28,
        wid: back ? 230 + rnd() * 120 : 120 + rnd() * 70 - 25 * E, ww: 0.0021, phw: rnd() * 6.28,
        tw: (0.0018 + 0.0032 * E) * (0.8 + rnd() * .5), pht: rnd() * 6.28,
        t0: 0.25 + rnd() * 0.3, op: back ? 0.75 : 0.92, gloss: back ? 0.35 : 0.85 + 0.25 * E,
      });
    }
    return out;
  }
  function couche(list, blurPx) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    for (let x = 0; x < W; x++) {
      const geo = list.map((R) => {
        const yc = R.y0 + R.slope * (x - 960) + R.amp * Math.sin(x * R.w + R.ph) + R.amp2 * Math.sin(x * R.w2 + R.ph2);
        const wid = R.wid * (1 + 0.3 * Math.sin(x * R.ww + R.phw));
        const tw = Math.sin(x * R.tw + R.pht);
        return { yc, wid, tw, s0: 0.62 * tw, face: 0.62 + 0.38 * Math.cos(tw * 1.5) };
      });
      for (let y = 0; y < H; y++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let i = 0; i < list.length; i++) {
          const R = list[i], G = geo[i], s = (y - G.yc) / G.wid, as = Math.abs(s);
          if (as > 1.12) continue;
          const t = R.t0 + 0.42 * (1 - as) + 0.22 * G.tw * s + 0.18 * (x / W);
          const c0 = pal(t);
          const body = (0.5 + 0.5 * Math.cos((s - G.s0) * 1.45)) * G.face;
          const spec = Math.exp(-(((s - G.s0) / 0.1) ** 2)) * R.gloss + Math.exp(-(((s - G.s0 * .6 + .35) / 0.22) ** 2)) * .18;
          const rim = Math.exp(-(((as - 0.965) / 0.028) ** 2)) * 0.3;
          const al = smooth(1.12, 0.86, as) * R.op;
          const L = spec + rim;
          const cr = c0[0] * (0.25 + 0.95 * body) + 255 * L, cg = c0[1] * (0.25 + 0.95 * body) + 240 * L, cb = c0[2] * (0.25 + 0.95 * body) + 220 * L;
          r = cr * al + r * (1 - al); g = cg * al + g * (1 - al); b = cb * al + b * (1 - al); a = al + a * (1 - al);
        }
        const p = (y * W + x) * 4;
        d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    if (!blurPx) return c;
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
    const x2 = c2.getContext('2d'); x2.filter = `blur(${blurPx}px)`; x2.drawImage(c, 0, 0);
    return c2;
  }

  // ---------- fond complet ----------
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const bx = bg.getContext('2d');
  bx.fillStyle = J.bg; bx.fillRect(0, 0, W, H);
  const glow = (x, y, r, col, al) => { const gr = bx.createRadialGradient(x, y, 0, x, y, r); const c = hex(col); gr.addColorStop(0, `rgba(${c},${al})`); gr.addColorStop(1, `rgba(${c},0)`); bx.fillStyle = gr; bx.fillRect(0, 0, W, H); };
  glow(1500, 420, 1100, J.glow[0], .30 + .12 * E);
  glow(700, 1000, 900, J.glow[1], .18 + .08 * E);
  const seed = { lundi: 11, mardi: 23, mercredi: 37, jeudi: 41, vendredi: 53, samedi: 67, dimanche: 79 }[JOUR] || 89;
  bx.drawImage(couche(rubans(seed, 2, true), 26), 0, 0);
  bx.drawImage(couche(rubans(seed + 7, E > .6 ? 3 : 2, false), 0), 0, 0);
  // zone du grand titre plus sombre pour garder le doré lisible
  const v = bx.createRadialGradient(380, 230, 0, 380, 230, 760); v.addColorStop(0, 'rgba(0,0,0,.62)'); v.addColorStop(1, 'rgba(0,0,0,0)');
  bx.fillStyle = v; bx.fillRect(0, 0, W, H);
  const v2 = bx.createLinearGradient(0, 0, 0, H); v2.addColorStop(0, 'rgba(0,0,0,.25)'); v2.addColorStop(.5, 'rgba(0,0,0,0)'); v2.addColorStop(1, 'rgba(0,0,0,.35)');
  bx.fillStyle = v2; bx.fillRect(0, 0, W, H);

  // mode « fond seul » : sert de décor à l'app (vague du jour sans les cartes)
  if (window.FOND_SEUL) {
    const st = document.getElementById('stage');
    [...st.children].forEach((c) => (c.style.visibility = 'hidden'));
    bg.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px';
    st.insertBefore(bg, st.firstChild);
    Object.assign(st.style, { transform: 'none', left: '0', top: '0' });
    return;
  }

  // ---------- verre liquide ----------
  // Modèle : chaque carte est une plaque de verre épaisse aux bords bombés (profil « squircle »).
  // - au centre : on voit le fond à travers, légèrement dépoli et plus saturé ;
  // - sur le bord bombé : la lumière est déviée (effet lentille), le fond y reste net et se courbe ;
  // - éclairage 3D du bord : reflet vif côté lumière (haut gauche), contre-reflet en bas à droite,
  //   effet Fresnel (le bord s'éclaircit quand il est vu de biais) et fine arête claire ;
  // - teinte adaptative : le verre ne s'assombrit que là où le fond est clair, pour garder le texte lisible.
  const stage = document.getElementById('stage');
  const plaques = [...stage.querySelectorAll('.w')].map((el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, r: 30, bez: Math.round(clamp(Math.min(el.offsetWidth, el.offsetHeight) * .095, 26, 42)) }));
  const pill = stage.querySelector('.cap0');
  if (pill) {
    let x = 0, y = 0, e = pill; while (e && e !== stage) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    plaques.push({ x, y, w: pill.offsetWidth, h: pill.offsetHeight, r: pill.offsetHeight / 2, bez: 12 });
  }
  const copie = (filtre) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.filter = filtre; x.drawImage(bg, 0, 0); return x.getImageData(0, 0, W, H).data; };
  const NET = copie('blur(1.2px) saturate(1.25)');      // ce que montre le bord bombé
  const DEP = copie('blur(9px) saturate(1.7)');          // le centre, dépoli
  // ombres portées douces (après les copies : l'ombre n'apparaît pas à travers le verre)
  for (const c of plaques) {
    const gc = hex(J.glow[0]); bx.save(); bx.shadowColor = `rgba(${gc[0] * .18 | 0},${gc[1] * .18 | 0},${gc[2] * .18 | 0},.62)`; bx.shadowBlur = c.bez > 20 ? 48 : 16; bx.shadowOffsetY = c.bez > 20 ? 20 : 6; bx.fillStyle = 'rgba(0,0,0,.6)';
    bx.beginPath(); bx.roundRect(c.x + 6, c.y + 8, c.w - 12, c.h - 12, c.r); bx.fill(); bx.restore();
  }
  const out = bx.getImageData(0, 0, W, H), O = out.data;
  const samp = (A, sx, sy, ch) => {
    sx = clamp(sx, 0, W - 1.001); sy = clamp(sy, 0, H - 1.001);
    const x0 = sx | 0, y0 = sy | 0, u = sx - x0, v = sy - y0, i = (y0 * W + x0) * 4 + ch;
    return (A[i] * (1 - u) + A[i + 4] * u) * (1 - v) + (A[i + W * 4] * (1 - u) + A[i + W * 4 + 4] * u) * v;
  };
  const norm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const L1 = norm(-0.5, -0.8, 0.9), L2 = norm(0.55, 0.75, 0.9);
  const H1 = norm(L1[0], L1[1], L1[2] + 1), H2 = norm(L2[0], L2[1], L2[2] + 1);
  for (const c of plaques) {
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2, hx = c.w / 2 - c.r, hy = c.h / 2 - c.r, BEZ = c.bez, DISP = BEZ * 1.25;
    for (let y = Math.floor(c.y) - 1; y <= c.y + c.h + 1; y++) for (let x = Math.floor(c.x) - 1; x <= c.x + c.w + 1; x++) {
      const px = x + .5 - cx, py = y + .5 - cy, qx = Math.abs(px) - hx, qy = Math.abs(py) - hy;
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - c.r;
      if (sd > 0.5) continue;
      let nx, ny;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; }
      else if (qx > qy) { nx = Math.sign(px); ny = 0; } else { nx = 0; ny = Math.sign(py); }
      const dIn = Math.max(0, -sd), t = clamp(dIn / BEZ), u = 1 - t;
      // pente du bord bombé : forte au bord, nulle au centre
      const pente = Math.min(5, u * u * u / Math.pow(Math.max(1e-3, 1 - u * u * u * u), .75));
      // effet lentille : le bord montre le fond juste à côté de la carte, comprimé et courbé
      const k = DISP * Math.pow(u, 2.2);
      const net = smooth(0.95, 0.15, t);            // 1 au bord (net), 0 au centre (dépoli)
      const ch = (s, m) => samp(NET, x + nx * k * m, y + ny * k * m, s) * net + samp(DEP, x + nx * k * m * .4, y + ny * k * m * .4, s) * (1 - net);
      let R = ch(0, 1.10), G = ch(1, 1.0), B = ch(2, 0.90);   // légère irisation sur le bord
      // teinte adaptative (verre sombre façon mode sombre d'Apple)
      // centre plus teinté (texte lisible), bord laissé clair (effet lentille visible)
      const lum = (R * .3 + G * .55 + B * .15) / 255, m = clamp(.3 + .38 * lum + .22 * lum * lum, .3, .76) * (.45 + .55 * smooth(0, .7, t)), kk = 1 - m;
      const top = clamp(1 - (y - c.y) / c.h);
      R = R * kk + 8 * m + 10 * top; G = G * kk + 8 * m + 10 * top; B = B * kk + 12 * m + 12 * top;
      // éclairage du bord
      const N = norm(nx * pente, ny * pente, 1);
      const s1 = Math.pow(Math.max(0, N[0] * H1[0] + N[1] * H1[1] + N[2] * H1[2]), 120);
      const s2 = Math.pow(Math.max(0, N[0] * H2[0] + N[1] * H2[1] + N[2] * H2[2]), 120);
      const fres = Math.pow(1 - N[2], 2.2);
      const arete = Math.exp(-dIn / .8);
      const lumiere = 255 * (1.05 * s1 + .55 * s2) + 95 * fres + 70 * arete;
      // ombre interne très légère côté opposé à la lumière : donne l'épaisseur
      const creux = Math.max(0, nx * L1[0] + ny * L1[1]) * Math.exp(-dIn / 10) * 18;
      // couleur du reflet : blanc teinté par le fond juste à l'extérieur du bord
      const ex = x + nx * 14, ey = y + ny * 14;
      const sr = samp(NET, ex, ey, 0), sg = samp(NET, ex, ey, 1), sb = samp(NET, ex, ey, 2), mx = Math.max(sr, sg, sb, 40);
      const cR = .62 + .38 * sr / mx, cG = .62 + .38 * sg / mx, cB = .62 + .38 * sb / mx;
      R += lumiere * cR - creux; G += lumiere * cG - creux; B += lumiere * cB - creux;
      const al = clamp(0.5 - sd), p = (y * W + x) * 4;
      O[p] = O[p] * (1 - al) + R * al; O[p + 1] = O[p + 1] * (1 - al) + G * al; O[p + 2] = O[p + 2] * (1 - al) + B * al;
    }
  }
  bx.putImageData(out, 0, 0);

  bg.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px';
  stage.insertBefore(bg, stage.firstChild);
  const css = document.createElement('style');
  css.textContent = `#stage{background:#000!important}.w{background:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border-color:transparent!important;box-shadow:none!important}.w{text-shadow:0 1px 3px rgba(0,0,0,.45)}.w .wt>span,.w .money .o,#kGraph .top .o,#kGraph .lg2,.stats span,.w .foot .cap,#kCal .lg{color:rgba(255,255,255,.78)!important}.w .sec{color:rgba(255,255,255,.62)!important}.w .empty,.w .pmore{color:rgba(255,255,255,.6)!important}.w ul.pl li.done .t{color:rgba(255,255,255,.5)!important}.w .mk{border-color:rgba(255,255,255,.6)!important}.cap0{background:none!important;border-color:transparent!important;backdrop-filter:none!important}`;
  document.head.appendChild(css);
  window.__FOND_OK = true;
})();
