/* Wyznaczanie drogi: A* po mapach przejścia (map/walk-XX.png) i połączeniach schodów (map/links.json).
   Działa w Web Workerze, żeby długie liczenie nie zamrażało strony. */
'use strict';

const X0 = 31744, Y0 = 30976;
const GW = 2560, GH = 2048, GWH = GW * GH, FL0 = 3, FL1 = 15;
const walk = {};
const adj = new Map();
let assets = null;

async function loadWalk(z) {
  const res = await fetch(`../map/walk-${String(z).padStart(2, '0')}.png`);
  if (!res.ok) throw new Error(`walk ${z}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const c = new OffscreenCanvas(GW, GH);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const d = g.getImageData(0, 0, GW, GH).data;
  const w = new Uint8Array(GWH);
  for (let i = 0, j = 0; j < GWH; i += 4, j++) w[j] = d[i] > 127 ? 1 : 0;
  walk[z] = w;
}

async function loadLinks() {
  const res = await fetch('../map/links.json');
  if (!res.ok) throw new Error(`links: ${res.status}`);
  const add = (a, b) => { const l = adj.get(a); l ? l.push(b) : adj.set(a, [b]); };
  for (const [z, x, y, x2, y2] of await res.json()) {
    const a = z * GWH + y * GW + x, b = (z + 1) * GWH + y2 * GW + x2;
    add(a, b); add(b, a);
  }
}

function loadAssets() {
  if (!assets) {
    assets = Promise.all([loadLinks(), ...Array.from({ length: FL1 - FL0 + 1 }, (_, i) => loadWalk(FL0 + i))]);
    assets.catch(() => { assets = null; });
  }
  return assets;
}

/** Najbliższe przejezdne pole w promieniu r. */
function snap(z, x, y, r = 14) {
  const w = walk[z];
  if (!w) return null;
  if (w[y * GW + x]) return [x, y];
  let best = null, bd = 1e9;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const X = x + dx, Y = y + dy;
    if (X < 0 || Y < 0 || X >= GW || Y >= GH || !w[Y * GW + X]) continue;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = [X, Y]; }
  }
  return best;
}

function findPath(s, g, margin, partial) {
  const x0 = Math.max(0, Math.min(s.x, g.x) - margin), x1 = Math.min(GW - 1, Math.max(s.x, g.x) + margin);
  const y0 = Math.max(0, Math.min(s.y, g.y) - margin), y1 = Math.min(GH - 1, Math.max(s.y, g.y) + margin);
  const WW = x1 - x0 + 1, N = WW * (y1 - y0 + 1), G = {}, P = {};
  const ga = z => G[z] || (P[z] = new Int32Array(N).fill(-1), G[z] = new Float32Array(N).fill(Infinity));
  const sid = s.z * N + (s.y - y0) * WW + (s.x - x0), gid = g.z * N + (g.y - y0) * WW + (g.x - x0);
  const h = (x, y) => { const dx = Math.abs(x - g.x), dy = Math.abs(y - g.y); return 1.15 * (dx + dy - 0.5858 * Math.min(dx, dy)); };

  // kopiec binarny na typed arrays
  let cap = 1 << 16, hf = new Float64Array(cap), hi = new Int32Array(cap), hn = 0;
  const push = (f, i) => {
    if (hn === cap) {
      cap *= 2;
      const a = new Float64Array(cap); a.set(hf); hf = a;
      const b = new Int32Array(cap); b.set(hi); hi = b;
    }
    let k = hn++;
    while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hf[k] = hf[p]; hi[k] = hi[p]; k = p; }
    hf[k] = f; hi[k] = i;
  };
  const pop = () => {
    const r = hi[0];
    hn--;
    if (hn > 0) {
      const f = hf[hn], i = hi[hn];
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= hn) break;
        if (c + 1 < hn && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= f) break;
        hf[k] = hf[c]; hi[k] = hi[c]; k = c;
      }
      hf[k] = f; hi[k] = i;
    }
    return r;
  };

  ga(s.z)[sid - s.z * N] = 0;
  push(h(s.x, s.y), sid);
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let pops = 0, found = false, bestM = 1e18, bestId = -1;

  while (hn) {
    const id = pop(), z = (id / N) | 0, loc = id - z * N;
    if (id === gid) { found = true; break; }
    if (++pops > 4e6) break;
    if (partial) {
      const bx = x0 + loc % WW, by = y0 + ((loc / WW) | 0), m = h(bx, by) + 90 * Math.abs(z - g.z);
      if (m < bestM) { bestM = m; bestId = id; }
    }
    const gz = G[z], gv = gz[loc], ax = x0 + loc % WW, ay = y0 + ((loc / WW) | 0), w = walk[z], pz = P[z];
    for (const [dx, dy, c] of D) {
      const X = ax + dx, Y = ay + dy;
      if (X < x0 || X > x1 || Y < y0 || Y > y1 || !w[Y * GW + X]) continue;
      const nl = (Y - y0) * WW + (X - x0), ng = gv + c;
      if (ng < gz[nl]) { gz[nl] = ng; pz[nl] = id; push(ng + h(X, Y), z * N + nl); }
    }
    const ln = adj.get(z * GWH + ay * GW + ax);
    if (ln) for (const k of ln) {
      const z2 = (k / GWH) | 0, r = k - z2 * GWH, Y = (r / GW) | 0, X = r % GW;
      if (X < x0 || X > x1 || Y < y0 || Y > y1) continue;
      const g2 = ga(z2), nl = (Y - y0) * WW + (X - x0), ng = gv + 3;
      if (ng < g2[nl]) { g2[nl] = ng; P[z2][nl] = id; push(ng + h(X, Y), z2 * N + nl); }
    }
  }
  if (!found && !(partial && bestId >= 0)) return null;

  const endId = found ? gid : bestId, nodes = [];
  for (let id = endId; id !== -1;) {
    const z = (id / N) | 0, loc = id - z * N;
    nodes.push([z, x0 + loc % WW, y0 + ((loc / WW) | 0)]);
    id = P[z][loc];
  }
  nodes.reverse();
  const segs = [];
  for (const [z, x, y] of nodes) {
    const L = segs[segs.length - 1];
    L && L.z === z ? L.pts.push([x, y]) : segs.push({ z, pts: [[x, y]] });
  }
  const last = nodes[nodes.length - 1];
  return { segs, steps: nodes.length - 1, partial: !found, left: Math.round(Math.hypot(last[1] - g.x, last[2] - g.y)), lastZ: last[0] };
}

self.onmessage = async ({ data: { id, from, to } }) => {
  try {
    if (!assets) self.postMessage({ id, phase: 'loading' });
    await loadAssets();
  } catch {
    self.postMessage({ id, error: 'load' });
    return;
  }
  self.postMessage({ id, phase: 'searching' });
  const sp = snap(from.z, from.x - X0, from.y - Y0), gp = snap(to.z, to.x - X0, to.y - Y0);
  if (!sp || !gp) { self.postMessage({ id, error: 'snap' }); return; }
  const S = { z: from.z, x: sp[0], y: sp[1] }, T = { z: to.z, x: gp[0], y: gp[1] };
  const r = findPath(S, T, 250, false) || findPath(S, T, 900, true);
  if (!r) { self.postMessage({ id, error: 'nopath' }); return; }
  self.postMessage({ id, result: { ...r, start: { x: X0 + S.x, y: Y0 + S.y, z: S.z } } });
};
