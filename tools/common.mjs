/* Wspólne dla narzędzi: wczytuje dane strony (js/data.js, js/route-core.js) i mapy przejścia w Node. Wymaga: npm i pngjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const pad = z => String(z).padStart(2, '0');
export const readJson = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

export function loadData() {
  return new Function(fs.readFileSync(path.join(ROOT, 'js/data.js'), 'utf8') + ';return { DATA, POS, STARTS };')();
}

export function loadRouter({ extraLinks = true } = {}) {
  const r = new Function(fs.readFileSync(path.join(ROOT, 'js/route-core.js'), 'utf8')
    + ';return { X0, Y0, GW, GH, GWH, FL0, FL1, walk, adj, addLink, snap, findPath, simplify };')();
  for (let z = r.FL0; z <= r.FL1; z++) r.walk[z] = readWalk(z);
  for (const l of readJson('map/links.json')) r.addLink(...l);
  if (extraLinks && fs.existsSync(path.join(ROOT, 'map/links-extra.json'))) for (const l of readJson('map/links-extra.json')) r.addLink(...l);
  return r;
}

export function readWalk(z) {
  const png = PNG.sync.read(fs.readFileSync(path.join(ROOT, `map/walk-${pad(z)}.png`)));
  const w = new Uint8Array(png.width * png.height);
  for (let i = 0, j = 0; j < w.length; i += 4, j++) w[j] = png.data[i] > 127 ? 1 : 0;
  return w;
}

/** Pola żółte na minimapie (schody, drabiny, dziury, liny) z map/floor-XX.png. */
export function readStairs(z) {
  const png = PNG.sync.read(fs.readFileSync(path.join(ROOT, `map/floor-${pad(z)}.png`)));
  const y = new Uint8Array(png.width * png.height);
  for (let i = 0, j = 0; j < y.length; i += 4, j++) y[j] = png.data[i] === 255 && png.data[i + 1] === 255 && png.data[i + 2] === 0 ? 1 : 0;
  return y;
}
