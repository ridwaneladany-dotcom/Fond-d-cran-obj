// Prototype : un fond par jour de la semaine + cartes en verre liquide.
// Tout est calculé pixel par pixel dans un canvas (lumière, plis, réfraction) : aucun visuel importé.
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
    dimanche: { nom: 'Dimanche · Aube',       energy: .32,  bg: '#07050c', glow: ['#9b6bd6', '#ff9f8a'], pal: ['#110b22', '#4a3878', '#b783cf', '#ffae9e', '#fff0e8'] },
  };
  const J = JOURS[window.JOUR] || JOURS.lundi, E = J.energy;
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
  const seed = { lundi: 11, mardi: 23, mercredi: 37, jeudi: 41, vendredi: 53, samedi: 67, dimanche: 79 }[window.JOUR] || 11;
  bx.drawImage(couche(rubans(seed, 2, true), 26), 0, 0);
  bx.drawImage(couche(rubans(seed + 7, E > .6 ? 3 : 2, false), 0), 0, 0);
  // zone du grand titre plus sombre pour garder le doré lisible
  const v = bx.createRadialGradient(380, 230, 0, 380, 230, 760); v.addColorStop(0, 'rgba(0,0,0,.62)'); v.addColorStop(1, 'rgba(0,0,0,0)');
  bx.fillStyle = v; bx.fillRect(0, 0, W, H);
  const v2 = bx.createLinearGradient(0, 0, 0, H); v2.addColorStop(0, 'rgba(0,0,0,.25)'); v2.addColorStop(.5, 'rgba(0,0,0,0)'); v2.addColorStop(1, 'rgba(0,0,0,.35)');
  bx.fillStyle = v2; bx.fillRect(0, 0, W, H);

  // ---------- verre liquide ----------
  const stage = document.getElementById('stage');
  const cards = [...stage.querySelectorAll('.w')].map((el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, r: 30 }));
  // version floutée et saturée de ce qu'il y a derrière le verre
  const fr = document.createElement('canvas'); fr.width = W; fr.height = H;
  const fx = fr.getContext('2d'); fx.filter = 'blur(18px) saturate(1.6)'; fx.drawImage(bg, 0, 0);
  const B = fx.getImageData(0, 0, W, H).data;
  // ombres portées douces sous chaque carte
  for (const c of cards) {
    bx.save(); bx.shadowColor = 'rgba(0,0,0,.55)'; bx.shadowBlur = 60; bx.shadowOffsetY = 24; bx.fillStyle = '#000';
    bx.beginPath(); bx.roundRect(c.x + 10, c.y + 14, c.w - 20, c.h - 20, c.r); bx.fill(); bx.restore();
  }
  const out = bx.getImageData(0, 0, W, H), O = out.data;
  const samp = (sx, sy, ch) => {
    sx = clamp(sx, 0, W - 1.001); sy = clamp(sy, 0, H - 1.001);
    const x0 = sx | 0, y0 = sy | 0, fx1 = sx - x0, fy1 = sy - y0, i = (y0 * W + x0) * 4 + ch;
    return (B[i] * (1 - fx1) + B[i + 4] * fx1) * (1 - fy1) + (B[i + W * 4] * (1 - fx1) + B[i + W * 4 + 4] * fx1) * fy1;
  };
  const LX = -0.55, LY = -0.83; // lumière venant du haut à gauche
  const BEZ = 30, DISP = 46;
  for (const c of cards) {
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2, hx = c.w / 2 - c.r, hy = c.h / 2 - c.r;
    for (let y = c.y - 1; y <= c.y + c.h + 1; y++) for (let x = c.x - 1; x <= c.x + c.w + 1; x++) {
      // distance signée au bord du rectangle arrondi (négative à l'intérieur)
      const px = x + .5 - cx, py = y + .5 - cy, qx = Math.abs(px) - hx, qy = Math.abs(py) - hy;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      const sd = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - c.r;
      if (sd > 0.5) continue;
      // normale vers l'extérieur
      let nx, ny;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; }
      else if (qx > qy) { nx = Math.sign(px); ny = 0; } else { nx = 0; ny = Math.sign(py); }
      const dIn = -sd, t = clamp(dIn / BEZ);
      // lentille : près du bord, la lumière est tirée vers l'intérieur (bord bombé)
      const k = (1 - t) ** 2.4 * DISP;
      const rr = samp(x - nx * k * 1.08, y - ny * k * 1.08, 0), gg = samp(x - nx * k, y - ny * k, 1), bb = samp(x - nx * k * 0.92, y - ny * k * 0.92, 2);
      // teinte sombre (lisibilité du texte blanc) + léger voile clair en haut
      const top = clamp(1 - (y - c.y) / c.h);
      // teinte adaptative : plus c'est clair derrière, plus le verre s'assombrit (lisibilité garantie)
      const lum = (rr * .3 + gg * .55 + bb * .15) / 255, m = clamp(.42 + .48 * lum, .42, .82), kk = 1 - m;
      let R = rr * kk + 9 * m + 12 * top, G2 = gg * kk + 9 * m + 12 * top, Bb = bb * kk + 14 * m + 14 * top;
      // reflets : arête éclairée côté lumière, contre-reflet en bas à droite, fin liseré partout
      const lit = Math.max(0, -(nx * LX + ny * LY)), dark = Math.max(0, nx * LX + ny * LY);
      const edge = Math.exp(-dIn / 1.6), band = Math.exp(-dIn / 7);
      const spec = 210 * lit ** 2 * edge + 70 * lit ** 3 * band + 70 * dark ** 2 * edge + 36 * edge + 14 * (1 - t) * band;
      R += spec; G2 += spec; Bb += spec;
      const al = clamp(0.5 - sd), p = (y * W + x) * 4;
      O[p] = O[p] * (1 - al) + R * al; O[p + 1] = O[p + 1] * (1 - al) + G2 * al; O[p + 2] = O[p + 2] * (1 - al) + Bb * al;
    }
  }
  bx.putImageData(out, 0, 0);

  bg.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px';
  stage.insertBefore(bg, stage.firstChild);
  const css = document.createElement('style');
  css.textContent = `#stage{background:#000!important}.w{background:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border-color:transparent!important;box-shadow:none!important}`;
  document.head.appendChild(css);
  window.__FOND_OK = true;
})();
