// Rend les fonds de la semaine avec ton vrai fond d'écran par-dessus : node rendu.js [jour…]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(fs.existsSync);
const base = fs.readFileSync(path.join(__dirname, 'base.html'), 'utf8');
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
for (const j of process.argv.slice(2).length ? process.argv.slice(2) : JOURS) {
  const html = path.join(__dirname, `_${j}.html`), png = path.join(__dirname, `${j}.png`);
  fs.writeFileSync(html, base.replace('</body>', `<script>window.JOUR=${JSON.stringify(j)}</script><script src="semaine.js"></script>\n</body>`));
  try { fs.unlinkSync(png); } catch {}
  const t = Date.now();
  execFileSync(EDGE, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--disable-extensions', '--force-device-scale-factor=1',
    `--user-data-dir=${path.join(require('os').tmpdir(), 'semaine-proto-edge-' + Date.now())}`, '--window-size=1920,1080', '--virtual-time-budget=8000',
    `--screenshot=${png}`, 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 180000 });
  console.log(j, fs.existsSync(png) ? 'ok' : 'ÉCHEC', ((Date.now() - t) / 1000).toFixed(1) + ' s');
}
