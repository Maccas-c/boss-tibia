/* Liczy z góry trasy z najbliższych miast do każdego bossa (js/data.js: POS, STARTS) i zapisuje map/routes.json.
   Strona pokazuje je od razu, bez liczenia w przeglądarce. Liczy na wszystkich rdzeniach, ok. kilku minut.
   Uruchomienie: npm i pngjs && node tools/build-routes.mjs            (wszyscy bossowie)
                 node tools/build-routes.mjs "Boss A" "Boss B"     (tylko wybrani, dopisuje do istniejącego pliku)
   Format: { "<boss>": { "<miasto>": { s: kroki, p: 1 = częściowa, l: ile kratek brakuje, g: [[piętro, kroki, x,y, x,y, ...], ...] } } }
   Punkty to tylko zakręty (lokalne: x - 31744, y - 30976). Klucz "auto" w bossie = nazwa najlepszego miasta. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ROOT, loadData, loadRouter } from './common.mjs';

const CANDIDATES = 4;

if (isMainThread) {
  const { POS, STARTS } = loadData();
  const only = process.argv.slice(2);
  for (const n of only) if (!POS[n]) throw new Error(`Brak pozycji dla "${n}" w js/data.js`);
  const jobs = [];
  for (const [boss, pins] of Object.entries(POS)) {
    if (only.length && !only.includes(boss)) continue;
    const p = pins[0];
    const near = STARTS.map(s => ({ s, d: Math.hypot(s[1] - p[0], s[2] - p[1]) + 40 * Math.abs(s[3] - p[2]) }))
      .sort((a, b) => a.d - b.d).slice(0, CANDIDATES);
    for (const { s } of near) jobs.push({ boss, start: s[0], from: { x: s[1], y: s[2], z: s[3] }, to: { x: p[0], y: p[1], z: p[2] } });
  }
  jobs.sort((a, b) => Math.hypot(b.from.x - b.to.x, b.from.y - b.to.y) - Math.hypot(a.from.x - a.to.x, a.from.y - a.to.y));
  const threads = Math.max(1, Math.min(os.cpus().length, 10));
  const out = {};
  let next = 0, done = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: threads }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: {} });
    const feed = () => (next < jobs.length ? w.postMessage(jobs[next++]) : (w.terminate(), resolve()));
    w.on('message', m => {
      if (m.ready) return feed();
      done++;
      if (m.route) (out[m.boss] ??= {})[m.start] = m.route;
      process.stdout.write(`\r${done}/${jobs.length} tras · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      feed();
    });
    w.on('error', reject);
  })));
  let full = 0, partial = 0;
  for (const routes of Object.values(out)) {
    const best = Object.entries(routes).sort(([, a], [, b]) => (a.p - b.p) || (a.p ? a.l - b.l : a.s - b.s))[0];
    routes.auto = best[0];
    best[1].p ? partial++ : full++;
  }
  const file = path.join(ROOT, 'map/routes.json');
  const merged = only.length && fs.existsSync(file) ? { ...JSON.parse(fs.readFileSync(file, 'utf8')), ...out } : out;
  const sorted = Object.fromEntries(Object.keys(merged).sort().map(k => [k, merged[k]]));
  fs.writeFileSync(file, JSON.stringify(sorted));
  console.log(`\nmap/routes.json: ${Object.keys(sorted).length} bossów (przeliczone: ${Object.keys(out).length}, pełne: ${full}, częściowe: ${partial})`);
} else {
  const r = loadRouter();
  parentPort.on('message', job => {
    const sp = r.snap(job.from.z, job.from.x - r.X0, job.from.y - r.Y0), gp = r.snap(job.to.z, job.to.x - r.X0, job.to.y - r.Y0);
    let route = null;
    if (sp && gp) {
      const S = { z: job.from.z, x: sp[0], y: sp[1] }, T = { z: job.to.z, x: gp[0], y: gp[1] };
      const res = r.findPath(S, T, 600, false, 4e7) || r.findPath(S, T, 600, true, 1.5e7);
      if (res) route = { s: res.steps, p: res.partial ? 1 : 0, l: res.left, g: res.segs.map(sg => [sg.z, sg.n, ...r.simplify(sg.pts).flat()]) };
    }
    parentPort.postMessage({ boss: job.boss, start: job.start, route });
  });
  parentPort.postMessage({ ready: true });
}
