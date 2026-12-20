// Zones validées : plans (année, mois, aujourd'hui) + calendrier 2 ans. Identiques dans les 5 propositions.
(function () {
  const css = document.createElement('style');
  css.textContent = `
  .w { position: absolute; border-radius: 28px; padding: 22px 24px 74px; overflow: hidden;
    background: linear-gradient(170deg, rgba(40, 40, 48, .56), rgba(22, 22, 28, .52));
    backdrop-filter: blur(44px) saturate(180%);
    border: 1px solid rgba(255, 255, 255, .10);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .09), 0 30px 60px -24px rgba(0, 0, 0, .7); }
  .w .wt { display: flex; justify-content: space-between; align-items: baseline; }
  .w .wt b { font-size: 13px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #ffb340; }
  .w .wt span { font-size: 13px; font-weight: 600; color: rgba(235, 235, 245, .5); }
  .w .money { display: flex; align-items: baseline; gap: 8px; margin-top: 12px; }
  .w .money .v { font-size: 32px; font-weight: 600; letter-spacing: -.03em; line-height: 1; }
  .w .money .o { font-size: 15px; color: rgba(235, 235, 245, .5); }
  .w .money .p { margin-left: auto; font-size: 13px; font-weight: 700; color: #ffb340; background: rgba(255, 179, 64, .13); padding: 3px 9px; border-radius: 99px; }
  .w .sec { display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 700; letter-spacing: .1em; color: rgba(235, 235, 245, .4); text-transform: uppercase; margin: 18px 0 4px; }
  .w ul.pl li { display: flex; gap: 11px; align-items: flex-start; font-size: 15px; line-height: 1.32; padding: 5.5px 0; }
  .w ul.pl li[hidden] { display: none; }
  .w ul.pl .t { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .w ul.pl li.done .t { color: rgba(235, 235, 245, .38); }
  .w .mk { flex: none; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid rgba(235, 235, 245, .38); margin-top: 0; display: grid; place-items: center; }
  .w li.done .mk { border: 0; background: linear-gradient(180deg, #ffc46b, #ff9500); }
  .w li.done .mk::after { content: ""; width: 4px; height: 8px; border: solid #fff; border-width: 0 2px 2px 0; transform: translateY(-1px) rotate(45deg); }
  .w ul.obj .mk { border-radius: 5.5px; border-color: rgba(255, 179, 64, .65); }
  .w .pmore { font-size: 12.5px; color: rgba(235, 235, 245, .38); padding-left: 29px; }
  .w .foot { position: absolute; left: 24px; right: 24px; bottom: 22px; }
  .w .foot .cap { display: flex; justify-content: space-between; font-size: 12.5px; color: rgba(235, 235, 245, .5); margin-bottom: 8px; }
  .w .foot .cap b { color: rgba(255, 255, 255, .9); font-weight: 600; }
  .w .bar { height: 5px; border-radius: 5px; background: rgba(255, 255, 255, .09); overflow: hidden; }
  .w .bar i { display: block; height: 100%; border-radius: 5px; background: linear-gradient(90deg, rgba(255, 255, 255, .55), rgba(255, 255, 255, .85)); }
  .w .bar.g i { background: linear-gradient(90deg, #ffe08a, #ff9f0a); }
  #kToday ul.pl li { font-size: 16px; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, .06); }
  #kToday ul.pl li:last-child { border-bottom: 0; }
  #kCal { padding-bottom: 22px; }
  #kCal .cal { margin: 14px auto 0; }
  #kCal .lg { position: absolute; left: 24px; right: 24px; bottom: 18px; display: flex; gap: 16px; font-size: 12px; color: rgba(235, 235, 245, .55); }
  #kCal .lg span { display: inline-flex; align-items: center; gap: 6px; }
  #kCal .lg i { width: 8px; height: 8px; border-radius: 50%; }
  `;
  document.head.appendChild(css);

  P.kept = (pos = {}) => {
    const { s, fmt, year, month, today } = P;
    const p = Object.assign({ year: [970, 96, 388, 500], month: [1382, 96, 388, 500], today: [970, 620, 800, 388], cal: [150, 690, 780, 318] }, pos);
    const box = (id, r) => `id="${id}" class="w" style="left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px"`;
    const yTime = 1 - (year.daysLeft - 1) / 365, mTime = 1 - (month.daysLeft - 1) / 31;
    const done = today.tasks.filter((t) => t.done).length;
    const plan = (o, label, meta, time, timeTxt) => `
      <div class="wt"><b>${label}</b><span>${meta}</span></div>
      <div class="money"><span class="v d tnum">${fmt.compact(o.act)}</span><span class="o">sur ${fmt.compact(o.target)}</span><span class="p tnum">${Math.round(o.act / o.target * 100)} %</span></div>
      <div class="sec"><span>Objectifs</span><span>${P.count(o.objectives)}</span></div>${P.items(o.objectives, 'obj')}
      <div class="sec"><span>Grosses tâches</span><span>${P.count(o.tasks)}</span></div>${P.items(o.tasks)}
      <div class="foot"><div class="cap"><span><b>${Math.round(time * 100)} %</b> ${timeTxt}</span><span>${o === year ? year.daysLeft + ' j restants' : 'encore ' + month.daysLeft + ' j'}</span></div><div class="bar"><i style="width:${time * 100}%"></i></div></div>`;
    const legend = `<div class="lg"><span><i style="background:rgba(255,255,255,.9)"></i>À venir</span><span><i style="background:rgba(255,255,255,.32)"></i>Passé</span><span><i style="background:#30d158"></i>Tout fait</span><span><i style="background:#ff9f0a"></i>En partie</span><span><i style="background:#ff453a"></i>Rien fait</span><span><i style="background:#ff375f"></i>Anniversaire</span></div>`;
    return `
      <div ${box('kYear', p.year)}>${plan(year, year.key, `Année ${year.idx} sur ${year.n}`, yTime, "de l'année écoulée")}</div>
      <div ${box('kMonth', p.month)}>${plan(month, month.Name, `Mois ${month.idx} sur ${month.n}`, mTime, 'du mois écoulé')}</div>
      <div ${box('kToday', p.today)}><div class="wt"><b>Aujourd'hui</b><span>${today.label}</span></div><div style="margin-top:10px">${P.items(today.tasks, 'task', 'keep')}</div>
        <div class="foot"><div class="cap"><span><b>${done} sur ${today.tasks.length}</b> faites</span><span>${today.tasks.length - done} restantes</span></div><div class="bar g"><i style="width:${done / today.tasks.length * 100}%"></i></div></div></div>
      <div ${box('kCal', p.cal)}><div class="wt"><b>2027 – 2028</b><span>${s.elapsed} jours passés sur ${s.totalDays}</span></div>${P.calendar({ maxW: p.cal[2] - 48, maxH: p.cal[3] - 100, maxScale: 1.3, R: 5.8 })}${legend}</div>`;
  };
  P.fitKept = () => ['kYear', 'kMonth', 'kToday'].forEach((id) => P.fit(document.getElementById(id)));
})();
