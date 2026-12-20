// Rend chaque fond proposé avec le vrai fond d'écran par-dessus : node rendu.js [nom…]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(fs.existsSync);
const base = fs.readFileSync(path.join(__dirname, 'base.html'), 'utf8');
const tweaks = JSON.parse(fs.readFileSync(path.join(__dirname, 'reglages.json'), 'utf8'));
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(tweaks);
for (const n of names) {
  const css = `#stage { background: #000 url('${n}.svg') center / cover no-repeat !important; }\n${tweaks[n] || ''}\n</style>`;
  const html = path.join(__dirname, `_${n}.html`);
  fs.writeFileSync(html, base.replace('</style>', css));
  const png = path.join(__dirname, `${n}.png`);
  try { fs.unlinkSync(png); } catch {}
  execFileSync(EDGE, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--disable-extensions', '--force-device-scale-factor=1',
    `--user-data-dir=${path.join(require('os').tmpdir(), 'fonds-proto-edge')}`, '--window-size=1920,1080', '--virtual-time-budget=4000',
    `--screenshot=${png}`, 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 60000 });
  console.log(n, fs.existsSync(png) ? 'ok' : 'ÉCHEC');
}
