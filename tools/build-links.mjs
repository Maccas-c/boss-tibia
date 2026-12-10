/* Buduje map/links-extra.json: przejścia między piętrami, których brakuje w map/links.json.
   Źródła (oba z tibia-map-data):
   1) żółte pola minimapy (schody, drabiny, dziury, liny) bez pary w links.json:
      - para żółte <-> żółte na sąsiednim piętrze w promieniu 3 kratek,
      - albo żółte pole, pod którym (albo nad którym) jest podłoga tylko na JEDNYM sąsiednim piętrze;
        pola z podłogą i wyżej, i niżej pomijamy, bo nie wiadomo, w którą stronę prowadzą;
   2) znaczniki "up" / "down" i "Levitate spot" z data/markers.json.
   Uruchomienie: npm i pngjs && node tools/build-links.mjs [markers.json]   (bez argumentu pobiera z GitHuba) */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJson, readWalk, readStairs } from './common.mjs';

const X0 = 31744, Y0 = 30976, GW = 2560, GH = 2048, N = GW * GH, FL0 = 3, FL1 = 15;
const MARKERS = 'https://raw.githubusercontent.com/tibiamaps/tibia-map-data/main/data/markers.json';
const markers = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : await (await fetch(MARKERS)).json();

const W = {}, Y = {};
for (let z = FL0; z <= FL1; z++) { W[z] = readWalk(z); Y[z] = readStairs(z); }
const inMap = (x, y) => x >= 0 && y >= 0 && x < GW && y < GH;

const ends = {};
const mark = (z, x, y) => (ends[z] ??= new Set()).add(y * GW + x);
for (const [z, x, y, x2, y2] of readJson('map/links.json')) { mark(z, x, y); mark(z + 1, x2, y2); }

const out = new Map();
const link = (z, a, b) => {
  if (!a || !b) return;
  out.set(`${z},${a},${b}`, [z, a[0], a[1], b[0], b[1]]);
  mark(z, a[0], a[1]); mark(z + 1, b[0], b[1]);
};
function nearest(z, x, y, r, test) {
  if (z < FL0 || z > FL1) return null;
  let best = null, bd = 1e9;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const X = x + dx, YY = y + dy;
    if (!inMap(X, YY) || !test(z, YY * GW + X)) continue;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = [X, YY]; }
  }
  return best;
}
const free = z => (zz, i) => !ends[zz]?.has(i) && Y[zz][i];
const floorTile = (zz, i) => W[zz][i] && !Y[zz][i];
const walkable = (zz, i) => W[zz][i] === 1;

// 1a) żółte <-> żółte w promieniu 3
let pairs = 0;
for (let z = FL0; z < FL1; z++) for (let i = 0; i < N; i++) {
  if (!Y[z][i] || ends[z]?.has(i)) continue;
  const x = i % GW, y = (i / GW) | 0, b = nearest(z + 1, x, y, 3, free(z + 1));
  if (b) { link(z, [x, y], b); pairs++; }
}
// 1b) żółte bez pary: kierunek tam, gdzie jest podłoga tylko na jednym sąsiednim piętrze
let oneWay = 0, skipped = 0;
for (let z = FL0; z <= FL1; z++) for (let i = 0; i < N; i++) {
  if (!Y[z][i] || ends[z]?.has(i)) continue;
  const x = i % GW, y = (i / GW) | 0;
  const dn = nearest(z + 1, x, y, 1, floorTile), up = nearest(z - 1, x, y, 1, floorTile);
  if (dn && !up) { link(z, [x, y], dn); oneWay++; }
  else if (up && !dn) { link(z - 1, up, [x, y]); oneWay++; }
  else if (up && dn) skipped++;
}
// 2) znaczniki
let fromMarkers = 0;
const DIR = { 'red up': [0, -1], 'red down': [0, 1], 'red left': [-1, 0], 'red right': [1, 0] };
for (const m of markers) {
  const x = m.x - X0, y = m.y - Y0, z = m.z;
  if (z < FL0 || z > FL1 || !inMap(x, y)) continue;
  const here = nearest(z, x, y, 2, walkable);
  if (!here) continue;
  const before = out.size;
  if (m.description === 'Levitate spot' && DIR[m.icon]) {
    const [dx, dy] = DIR[m.icon];
    if (z - 1 >= FL0) link(z - 1, nearest(z - 1, x + dx, y + dy, 1, walkable), here);
    if (z + 1 <= FL1) link(z, here, nearest(z + 1, x + dx, y + dy, 1, walkable));
  } else if (m.icon === 'down' && z + 1 <= FL1 && !ends[z]?.has(here[1] * GW + here[0])) {
    link(z, here, nearest(z + 1, x, y, 2, walkable));
  } else if (m.icon === 'up' && z - 1 >= FL0 && !ends[z]?.has(here[1] * GW + here[0])) {
    link(z - 1, nearest(z - 1, x, y, 2, walkable), here);
  }
  fromMarkers += out.size - before;
}

const list = [...out.values()];
fs.writeFileSync(path.join(ROOT, 'map/links-extra.json'), JSON.stringify(list));
console.log(`links-extra.json: ${list.length} przejść (pary żółtych: ${pairs}, jednoznaczne: ${oneWay}, znaczniki: ${fromMarkers}; pominięte niejednoznaczne: ${skipped})`);
