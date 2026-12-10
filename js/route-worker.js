/* Liczenie trasy na żywo (własny start, własna pozycja bossa, dojście boss → boss).
   Trasy z miast do bossów są policzone z góry w map/routes.json (tools/build-routes.mjs). */
'use strict';
importScripts('route-core.js');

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

async function loadLinks(file, optional) {
  const res = await fetch(`../map/${file}`);
  if (!res.ok) { if (optional) return; throw new Error(`${file}: ${res.status}`); }
  for (const l of await res.json()) addLink(...l);
}

function loadAssets() {
  if (!assets) {
    assets = Promise.all([
      loadLinks('links.json'), loadLinks('links-extra.json', true),
      ...Array.from({ length: FL1 - FL0 + 1 }, (_, i) => loadWalk(FL0 + i)),
    ]);
    assets.catch(() => { assets = null; });
  }
  return assets;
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
  const r = findPath(S, T, 400, false, 1.2e7) || findPath(S, T, 600, true, 6e6);
  if (!r) { self.postMessage({ id, error: 'nopath' }); return; }
  self.postMessage({ id, result: r });
};
