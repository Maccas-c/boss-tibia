/* Silnik tras: graf pól przejezdnych (map/walk-XX.png) + przejścia między piętrami, A* z kopcem na typed arrays.
   Wspólny dla przeglądarki (js/route-worker.js) i narzędzia tools/build-routes.mjs. Bez zależności od DOM. */
'use strict';

const X0 = 31744, Y0 = 30976;
const GW = 2560, GH = 2048, GWH = GW * GH, FL0 = 3, FL1 = 15;
const FLOOR_COST = 3;
const walk = {};
const adj = new Map();

/** Przejście (x,y) na piętrze z <-> (x2,y2) na piętrze z+1, współrzędne lokalne. */
function addLink(z, x, y, x2, y2) {
  const a = z * GWH + y * GW + x, b = (z + 1) * GWH + y2 * GW + x2;
  const la = adj.get(a); la ? la.push(b) : adj.set(a, [b]);
  const lb = adj.get(b); lb ? lb.push(a) : adj.set(b, [a]);
}

/** Najbliższe przejezdne pole w promieniu r. */
function snap(z, x, y, r = 14) {
  const w = walk[z];
  if (!w) return null;
  if (x >= 0 && y >= 0 && x < GW && y < GH && w[y * GW + x]) return [x, y];
  let best = null, bd = 1e9;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const X = x + dx, Y = y + dy;
    if (X < 0 || Y < 0 || X >= GW || Y >= GH || !w[Y * GW + X]) continue;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = [X, Y]; }
  }
  return best;
}

/**
 * A* z s do g ({z,x,y}, lokalne). margin: o ile kratek ramka szukania wychodzi poza start i cel.
 * partial: gdy brak pełnej drogi, zwróć drogę do punktu najbliższego celowi. maxPops: budżet kroków.
 */
function findPath(s, g, margin, partial, maxPops = 4e6) {
  const x0 = Math.max(0, Math.min(s.x, g.x) - margin), x1 = Math.min(GW - 1, Math.max(s.x, g.x) + margin);
  const y0 = Math.max(0, Math.min(s.y, g.y) - margin), y1 = Math.min(GH - 1, Math.max(s.y, g.y) + margin);
  const WW = x1 - x0 + 1, N = WW * (y1 - y0 + 1), G = {}, P = {};
  const ga = z => G[z] || (P[z] = new Int32Array(N).fill(-1), G[z] = new Float32Array(N).fill(Infinity));
  const sid = s.z * N + (s.y - y0) * WW + (s.x - x0), gid = g.z * N + (g.y - y0) * WW + (g.x - x0);
  const hxy = (x, y) => { const dx = Math.abs(x - g.x), dy = Math.abs(y - g.y); return 1.15 * (dx + dy - 0.5858 * Math.min(dx, dy)); };
  const h = (x, y, z) => hxy(x, y) + FLOOR_COST * Math.abs(z - g.z);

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
  push(h(s.x, s.y, s.z), sid);
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let pops = 0, found = false, bestM = 1e18, bestId = -1;

  while (hn) {
    const id = pop(), z = (id / N) | 0, loc = id - z * N;
    if (id === gid) { found = true; break; }
    if (++pops > maxPops) break;
    const ax = x0 + loc % WW, ay = y0 + ((loc / WW) | 0);
    if (partial) {
      const m = hxy(ax, ay) + 90 * Math.abs(z - g.z);
      if (m < bestM) { bestM = m; bestId = id; }
    }
    const gz = G[z], gv = gz[loc], w = walk[z], pz = P[z];
    for (const [dx, dy, c] of D) {
      const X = ax + dx, Y = ay + dy;
      if (X < x0 || X > x1 || Y < y0 || Y > y1 || !w[Y * GW + X]) continue;
      const nl = (Y - y0) * WW + (X - x0), ng = gv + c;
      if (ng < gz[nl]) { gz[nl] = ng; pz[nl] = id; push(ng + h(X, Y, z), z * N + nl); }
    }
    const ln = adj.get(z * GWH + ay * GW + ax);
    if (ln) for (const k of ln) {
      const z2 = (k / GWH) | 0, r = k - z2 * GWH, Y = (r / GW) | 0, X = r % GW;
      if (X < x0 || X > x1 || Y < y0 || Y > y1 || !walk[z2] || !walk[z2][Y * GW + X]) continue;
      const g2 = ga(z2), nl = (Y - y0) * WW + (X - x0), ng = gv + FLOOR_COST;
      if (ng < g2[nl]) { g2[nl] = ng; P[z2][nl] = id; push(ng + h(X, Y, z2), z2 * N + nl); }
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
  for (const sg of segs) sg.n = sg.pts.length - 1;
  const last = nodes[nodes.length - 1];
  return { segs, steps: nodes.length - 1, partial: !found, left: Math.round(Math.hypot(last[1] - g.x, last[2] - g.y)), lastZ: last[0] };
}

/** Zostawia tylko punkty, w których droga skręca (do zapisu i rysowania). */
function simplify(pts) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = out[out.length - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    if (Math.sign(bx - ax) !== Math.sign(cx - bx) || Math.sign(by - ay) !== Math.sign(cy - by)
      || (bx - ax) * (cy - by) !== (by - ay) * (cx - bx)) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
