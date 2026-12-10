/* Tibia Nemesis Tracker: lista bossów, liczniki, mapa i trasa. Dane w js/data.js. */
'use strict';

const COOLDOWN = 3 * 60 * 60 * 1000;
const X0 = 31744, Y0 = 30976, MAP_W = 2560, MAP_H = 2048;
const FLOOR_MIN = 3, FLOOR_MAX = 15;
const ZOOM_MIN = 0.15, ZOOM_MAX = 10;
const COLORS = { todo: '#f5b83d', done: '#34d399', sel: '#38bdf8', path: '#ff4fd8', plan: '#a78bfa', start: '#a78bfa', ink: '#05080c' };
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/* ---------- narzędzia ---------- */
const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* tryb prywatny itp. */ } },
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = name => `<svg class="i"><use href="#i-${name}"/></svg>`;
const floorLabel = z => z === 7 ? '0' : z < 7 ? '+' + (7 - z) : '−' + (z - 7);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmtLeft = ms => {
  const m = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m} min`;
};
const ago = ms => {
  const m = Math.floor(ms / 60000);
  return m < 1 ? 'przed chwilą' : m < 60 ? `${m} min temu` : `${Math.floor(m / 60)}h ${m % 60}m temu`;
};
const wiki = n => 'https://tibia.fandom.com/wiki/Special:Search?go=Go&query=' + encodeURIComponent(n);
const isMobile = () => matchMedia('(max-width: 900px)').matches;

function toast(text, kind = 'ok') {
  const el = document.createElement('div');
  el.className = 'toast' + (kind === 'err' ? ' err' : '');
  el.innerHTML = icon(kind === 'err' ? 'x' : 'check') + `<span>${esc(text)}</span>`;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2400);
}

/* ---------- stan (klucze localStorage zgodne z poprzednią wersją) ---------- */
/* Z serwerem (CONFIG.api) sprawdzenia przychodzą z API, lokalna kopia jest pomijana. */
const API = (typeof CONFIG !== 'undefined' && CONFIG.api || '').replace(/\/+$/, '');
const checks = API ? {} : store.get('checks', {});
const notes = store.get('notes', {});
const custom = store.get('custom', {});
let cfg = store.get('cfg', { nick: '', hook: '' });
const ui = Object.assign({ filter: 'all', special: true, auto: true, collapsed: [] }, store.get('ui', {}));
const saveUi = () => store.set('ui', ui);

const BOSSES = [];
for (const [c, list] of Object.entries(DATA)) {
  for (const raw of list) BOSSES.push({ c, raw, n: raw.replace(/[()]/g, ''), sp: raw.startsWith('('), id: c + '|' + raw });
}
const byId = Object.fromEntries(BOSSES.map(b => [b.id, b]));

const pins = b => { const k = custom[b.id]; return k ? [[k.x, k.y, k.z, 0]] : POS[b.n] || []; };
const isDone = (b, now = Date.now()) => { const s = checks[b.id]; return !!s && now - s.t < COOLDOWN; };
const leftMs = (b, now = Date.now()) => COOLDOWN - (now - checks[b.id].t);
const shownBySpecial = b => ui.special || !b.sp;

/* Start trasy: 'auto' (najbliższe miasto), 'custom' (punkt kliknięty na mapie) albo nazwa miasta.
   Poprzednia wersja trzymała indeks w 'startIdx' (11 = własny punkt). */
if (localStorage.getItem('start') === null && localStorage.getItem('startIdx') !== null) {
  const i = store.get('startIdx', 0);
  store.set('start', i === 11 ? 'custom' : STARTS[i]?.[0] ?? 'auto');
}
const startChoice = () => store.get('start', 'auto');
const cityStart = name => { const s = STARTS.find(c => c[0] === name); return s ? { x: s[1], y: s[2], z: s[3], name: s[0] } : null; };
function startPt() {
  const c = startChoice();
  if (c === 'auto') return null;
  if (c === 'custom') return store.get('cstart', null);
  return cityStart(c);
}
function nearestCity(p) {
  const s = STARTS.map(c => ({ c, d: Math.hypot(c[1] - p.x, c[2] - p.y) + 40 * Math.abs(c[3] - p.z) })).sort((a, b) => a.d - b.d)[0].c;
  return cityStart(s[0]);
}

/* ---------- widok mapy ---------- */
const V = {
  z: 7, cx: 32360, cy: 32150, s: 0.45,
  sel: null, placing: null, placingStart: false,
  plan: [], path: null, routeInfo: null, touched: false,
};
const cv = $('#cv'), ctx = cv.getContext('2d');
let cw = 0, ch = 0;
const sx = x => (x - V.cx) * V.s + cw / 2, sy = y => (y - V.cy) * V.s + ch / 2;
const tx = x => (x - cw / 2) / V.s + V.cx, ty = y => (y - ch / 2) / V.s + V.cy;

const floorImgs = {};
function floorImg(z) {
  if (!floorImgs[z]) {
    const im = new Image();
    im.onload = requestDraw;
    im.src = `map/floor-${String(z).padStart(2, '0')}.png`;
    floorImgs[z] = im;
  }
  return floorImgs[z];
}

new ResizeObserver(() => {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  if (!r.width || !r.height) return;
  cw = r.width; ch = r.height;
  cv.width = Math.round(cw * d); cv.height = Math.round(ch * d);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  draw();
}).observe(cv);

let drawQueued = false, pulseTimer = 0;
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; draw(); });
}

function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function pill(x, y, text, bg, fg, font = `600 12px ${FONT}`) {
  ctx.font = font;
  const w = ctx.measureText(text).width + 14, h = 20;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y - h / 2, w, h, 10) : ctx.rect(x, y - h / 2, w, h);
  ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = 'rgba(148,163,184,.25)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(text, x + 7, y + 0.5);
}
function badge(x, y, r, text, bg, fg) {
  circle(x, y, r); ctx.fillStyle = bg; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = COLORS.ink; ctx.stroke();
  ctx.fillStyle = fg; ctx.font = `700 ${r > 9 ? 12 : 11}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

function draw() {
  if (!cw) return;
  const now = Date.now();
  ctx.fillStyle = '#05080c';
  ctx.fillRect(0, 0, cw, ch);

  const im = floorImg(V.z);
  if (im.complete && im.naturalWidth) {
    ctx.imageSmoothingEnabled = V.s < 1;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im, sx(X0), sy(Y0), MAP_W * V.s, MAP_H * V.s);
    ctx.fillStyle = 'rgba(5,8,12,.24)';
    ctx.fillRect(sx(X0), sy(Y0), MAP_W * V.s, MAP_H * V.s);
  }

  // kolejność bossów (linia przerywana)
  if (V.plan.length) {
    ctx.save();
    ctx.strokeStyle = COLORS.plan; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
    ctx.shadowColor = COLORS.plan; ctx.shadowBlur = 6;
    ctx.beginPath();
    let pen = false;
    for (const id of V.plan) {
      const q = pins(byId[id])[0];
      if (!q || q[2] !== V.z) { pen = false; continue; }
      pen ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1]));
      pen = true;
    }
    ctx.stroke();
    ctx.restore();
  }

  // wyznaczona droga
  if (V.path) {
    const lw = Math.max(3, V.s * 1.4);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const sg of V.path.segs) {
      if (sg.z !== V.z) continue;
      ctx.beginPath();
      sg.pts.forEach(([x, y], i) => { const A = sx(X0 + x + .5), B = sy(Y0 + y + .5); i ? ctx.lineTo(A, B) : ctx.moveTo(A, B); });
      ctx.lineWidth = lw + 3; ctx.strokeStyle = 'rgba(5,8,12,.85)'; ctx.stroke();
      ctx.save(); ctx.shadowColor = COLORS.path; ctx.shadowBlur = 12;
      ctx.lineWidth = lw; ctx.strokeStyle = COLORS.path; ctx.stroke();
      ctx.restore();
    }
    V.path.segs.forEach((sg, i) => {
      if (sg.z !== V.z) return;
      const next = V.path.segs[i + 1], prev = V.path.segs[i - 1];
      for (const [o, q] of [[next, sg.pts[sg.pts.length - 1]], [prev, sg.pts[0]]]) {
        if (!o) continue;
        badge(sx(X0 + q[0] + .5), sy(Y0 + q[1] + .5), 10, o.z > V.z ? '↓' : '↑', '#fff', '#2a0622');
      }
    });
  }

  // częściowa trasa: przerywana linia od końca drogi do bossa
  if (V.path?.partial && V.path.goal) {
    const last = V.path.segs[V.path.segs.length - 1], e = last.pts[last.pts.length - 1];
    if (last.z === V.z) {
      ctx.save();
      ctx.setLineDash([2, 6]); ctx.lineCap = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,79,216,.75)';
      ctx.beginPath(); ctx.moveTo(sx(X0 + e[0] + .5), sy(Y0 + e[1] + .5)); ctx.lineTo(sx(V.path.goal.x), sy(V.path.goal.y)); ctx.stroke();
      ctx.restore();
      badge(sx(X0 + e[0] + .5), sy(Y0 + e[1] + .5), 10, '?', '#fff', '#2a0622');
    }
  }

  // punkt startu
  const sp = V.path ? V.path.start : startPt();
  if (sp && sp.z === V.z) {
    const A = sx(sp.x), B = sy(sp.y);
    ctx.save(); ctx.shadowColor = COLORS.start; ctx.shadowBlur = 14;
    badge(A, B, 10, 'S', COLORS.start, '#160b33');
    ctx.restore();
  }

  // piny bossów
  let selOnFloor = false;
  for (const { b, q, first } of visiblePins(V.z)) {
    const X = sx(q[0]), Y = sy(q[1]);
    if (X < -40 || Y < -40 || X > cw + 40 || Y > ch + 40) continue;
    const sel = V.sel === b.id, done = isDone(b, now), hint = q[3] === 2;
    const color = done ? COLORS.done : COLORS.todo;
    const r = sel ? 8 : q[3] === 0 ? 6 : 4.5;
    if (sel) {
      selOnFloor = true;
      const k = (now % 1400) / 1400;
      circle(X, Y, 12 + k * 16);
      ctx.strokeStyle = `rgba(56,189,248,${0.55 * (1 - k)})`; ctx.lineWidth = 2; ctx.stroke();
      circle(X, Y, r + 5);
      ctx.strokeStyle = COLORS.sel; ctx.lineWidth = 2.5; ctx.stroke();
    }
    if (hint) {
      circle(X, Y, 6);
      ctx.setLineDash([3, 3]); ctx.lineWidth = 2; ctx.strokeStyle = '#cbd5e1'; ctx.stroke(); ctx.setLineDash([]);
    } else {
      ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = sel ? 18 : 10;
      circle(X, Y, r); ctx.fillStyle = color; ctx.fill();
      ctx.restore();
      circle(X, Y, r); ctx.lineWidth = 2; ctx.strokeStyle = COLORS.ink; ctx.stroke();
    }
    if (!hint && (sel || V.s >= 1.1 || (V.s >= 0.6 && first))) {
      pill(X + r + 6, Y, b.n, sel ? 'rgba(14,40,56,.92)' : 'rgba(10,14,20,.86)', sel ? '#e0f4ff' : '#e6edf3');
    }
  }

  // numery w zaplanowanej kolejności
  V.plan.forEach((id, i) => {
    const q = pins(byId[id])[0];
    if (!q || q[2] !== V.z) return;
    badge(sx(q[0]) - 11, sy(q[1]) - 11, 9, String(i + 1), COLORS.plan, '#160b33');
  });

  clearTimeout(pulseTimer);
  if (selOnFloor) pulseTimer = setTimeout(requestDraw, 50);
}

function visiblePins(z) {
  const out = [];
  for (const b of BOSSES) {
    if (!shownBySpecial(b) && V.sel !== b.id) continue;
    pins(b).forEach((q, i) => { if (q[2] === z) out.push({ b, q, first: i === 0 }); });
  }
  return out;
}

function renderFloors() {
  const has = {};
  for (const b of BOSSES) for (const q of pins(b)) has[q[2]] = (has[q[2]] || 0) + 1;
  let h = '';
  for (let z = FLOOR_MIN; z <= FLOOR_MAX; z++) {
    const t = `Piętro ${floorLabel(z)}${has[z] ? ` · ${has[z]} pozycji` : ''}`;
    h += `<button class="${z === V.z ? 'on' : ''} ${has[z] ? 'has' : ''}" data-z="${z}" title="${t}" aria-label="${t}" aria-pressed="${z === V.z}">${floorLabel(z)}</button>`;
  }
  $('#floors').innerHTML = h;
}

function setFloor(z) {
  z = clamp(z, FLOOR_MIN, FLOOR_MAX);
  if (z === V.z) return;
  V.z = z;
  renderFloors();
  if (V.placing || V.placingStart) renderCard();
  requestDraw();
}

let flyToken = 0;
function fly(x, y, z, s) {
  if (z !== V.z) { V.z = z; renderFloors(); }
  const x0 = V.cx, y0 = V.cy, s0 = V.s, s1 = s || Math.max(V.s, 1.6), t0 = performance.now(), tok = ++flyToken;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  (function step(t) {
    if (tok !== flyToken) return;
    const k = reduce ? 1 : Math.min(1, (t - t0) / 380), e = 1 - Math.pow(1 - k, 3);
    V.cx = x0 + (x - x0) * e; V.cy = y0 + (y - y0) * e; V.s = s0 + (s1 - s0) * e;
    draw();
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}

function fit(sg) {
  let a = 1e9, b = 1e9, c = -1, d = -1;
  for (const [x, y] of sg.pts) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
  const cardH = $('#card').hidden ? 0 : $('#card').offsetHeight + 16;
  const s = clamp(Math.min(cw / (c - a + 80), (ch - cardH) / (d - b + 80)), 0.3, 6);
  fly(X0 + (a + c) / 2, Y0 + (b + d) / 2 + cardH / 2 / s, sg.z, s);
}

function zoomAt(px, py, factor) {
  const wx = tx(px), wy = ty(py);
  V.s = clamp(V.s * factor, ZOOM_MIN, ZOOM_MAX);
  V.cx = wx - (px - cw / 2) / V.s;
  V.cy = wy - (py - ch / 2) / V.s;
  requestDraw();
}

/* ---------- interakcje z mapą: przeciąganie, pinch, kółko, klawiatura ---------- */
const ptrs = new Map();
let drag = null, pinch = null;
const local = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, local(e));
  flyToken++;
  if (!V.touched) { V.touched = true; updateHint(); }
  if (ptrs.size === 1) {
    drag = { ...local(e), cx: V.cx, cy: V.cy, moved: false };
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: V.s, wx: tx(m.x), wy: ty(m.y) };
    if (drag) drag.moved = true;
  }
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, local(e));
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    V.s = clamp(pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, ZOOM_MIN, ZOOM_MAX);
    V.cx = pinch.wx - (m.x - cw / 2) / V.s;
    V.cy = pinch.wy - (m.y - ch / 2) / V.s;
    requestDraw();
  } else if (drag) {
    const p = local(e), dx = p.x - drag.x, dy = p.y - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    V.cx = drag.cx - dx / V.s; V.cy = drag.cy - dy / V.s;
    requestDraw();
  }
});
const endPointer = e => {
  if (!ptrs.delete(e.pointerId)) return;
  if (pinch) { if (ptrs.size < 2) pinch = null; drag = null; return; }
  const d = drag;
  drag = null;
  if (e.type === 'pointerup' && d && !d.moved) mapClick(local(e));
};
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);

function mapClick({ x, y }) {
  const pt = { x: Math.round(tx(x)), y: Math.round(ty(y)), z: V.z };
  if (V.placingStart) {
    store.set('cstart', { ...pt, name: 'Własny punkt' });
    cancelPlace();
    toast('Punkt startu ustawiony');
    if (V.sel && ui.auto && pins(byId[V.sel]).length) guide(V.sel); else requestDraw();
    return;
  }
  if (V.placing) {
    const bid = V.placing;
    custom[bid] = pt;
    store.set('custom', custom);
    cancelPlace();
    renderFloors();
    select(bid, { go: false });
    toast('Pozycja zapisana');
    return;
  }
  let best = null, bd = 16;
  for (const { b, q } of visiblePins(V.z)) {
    const d = Math.hypot(sx(q[0]) - x, sy(q[1]) - y);
    if (d < bd) { bd = d; best = b; }
  }
  if (best) select(best.id, { go: false, scroll: true });
}

cv.addEventListener('wheel', e => {
  e.preventDefault();
  const p = local(e);
  zoomAt(p.x, p.y, Math.pow(1.2, clamp(-e.deltaY / 100, -2, 2)));
}, { passive: false });

cv.addEventListener('keydown', e => {
  const step = 90 / V.s;
  const keys = {
    ArrowLeft: () => { V.cx -= step; }, ArrowRight: () => { V.cx += step; },
    ArrowUp: () => { V.cy -= step; }, ArrowDown: () => { V.cy += step; },
    '+': () => zoomAt(cw / 2, ch / 2, 1.4), '=': () => zoomAt(cw / 2, ch / 2, 1.4), '-': () => zoomAt(cw / 2, ch / 2, 1 / 1.4),
    PageUp: () => setFloor(V.z - 1), PageDown: () => setFloor(V.z + 1),
  };
  if (!keys[e.key]) return;
  e.preventDefault();
  keys[e.key]();
  requestDraw();
});

$('#zi').onclick = () => zoomAt(cw / 2, ch / 2, 1.4);
$('#zo').onclick = () => zoomAt(cw / 2, ch / 2, 1 / 1.4);
$('#home').onclick = () => {
  const s = V.path?.start || startPt();
  s ? fly(s.x, s.y, s.z, 1.2) : toast('Start „najbliższe miasto” wybiera się przy trasie do bossa');
};
$('#floors').onclick = e => { const b = e.target.closest('[data-z]'); if (b) setFloor(+b.dataset.z); };

/* ---------- wybór bossa i karta szczegółów ---------- */
function select(bid, { go = true, scroll = go, auto = true } = {}) {
  V.sel = bid;
  if (V.path && V.path.boss !== bid) V.path = null;
  if (V.routeInfo && V.routeInfo.boss !== bid) V.routeInfo = null;
  const b = byId[bid], p = pins(b);
  if (go && isMobile()) setView('map');
  renderList();
  renderCard();
  if (go && p.length) fly(p[0][0], p[0][1], p[0][2]);
  else requestDraw();
  if (scroll) document.querySelector(`.boss[data-id="${CSS.escape(bid)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (auto && ui.auto && p.length) guide(bid);
}

function deselect() {
  V.sel = null; V.path = null; V.routeInfo = null;
  guideToken++;
  setBusy(null);
  renderList(); renderCard(); requestDraw();
}

function statusText(b, now = Date.now()) {
  const s = checks[b.id];
  if (isDone(b, now)) return `<b class="st-done">Sprawdzony</b> przez ${esc(s.by)} · wraca za <span data-left="${esc(b.id)}">${fmtLeft(leftMs(b, now))}</span>`;
  return `<b class="st-todo">Do sprawdzenia</b>${s ? ` · ostatnio ${esc(s.by)}, ${ago(now - s.t)}` : ''}`;
}

function ring(b, now = Date.now()) {
  return isDone(b, now)
    ? `<span class="ring done" style="--p:${(leftMs(b, now) / COOLDOWN).toFixed(3)}" data-ring="${esc(b.id)}"></span>`
    : '<span class="ring todo"></span>';
}

function renderCard() {
  const el = $('#card');
  let h = '';

  if (V.placing || V.placingStart) {
    const what = V.placing ? `Ustaw pozycję: ${esc(byId[V.placing].n)}` : 'Ustaw punkt startu';
    h = `<div class="card-head"><div class="card-title"><h3>${what}</h3>
      <p>Kliknij miejsce na mapie. Teraz: piętro <b>${floorLabel(V.z)}</b>, zmienisz je po lewej.</p></div></div>
      <div class="card-actions"><button class="btn btn-sm" data-act="cancel-place">${icon('x')}Anuluj</button></div>`;
  } else {
    if (V.sel) h += bossCard(byId[V.sel]);
    if (V.plan.length) h += planCard();
  }

  el.hidden = !h;
  el.innerHTML = h;
  updateHint();
}

function bossCard(b) {
  const now = Date.now(), p = pins(b);
  const chips = p.length
    ? `<div class="chips">${p.map((q, i) => `<button class="pchip t${q[3]}" data-act="fly" data-i="${i}" title="Pokaż na mapie"><span class="fl">${floorLabel(q[2])}</span>${TYPE[q[3]]}</button>`).join('')}</div>`
    : '<p class="card-text">Brak współrzędnych. Ustaw pin ręcznie przyciskiem „Ustaw pozycję”.</p>';

  const ri = V.routeInfo;
  const route = ri && ri.boss === b.id ? routeSection(ri, p) : '';

  const note = notes[b.id] ? `<div class="card-sec"><h4>Notatka</h4><p class="card-text" style="white-space:pre-wrap">${esc(notes[b.id])}</p></div>` : '';

  return `<div class="card-head">${ring(b, now)}
      <div class="card-title"><h3>${esc(b.n)}${b.sp ? '<span class="tag">w nawiasie</span>' : ''}</h3><p>${esc(b.c)} · ${statusText(b, now)}</p></div>
      <button class="btn btn-ghost btn-icon btn-sm" data-act="close" aria-label="Zamknij">${icon('x')}</button></div>
    ${route}
    <div class="card-sec"><h4>Pozycje na mapie</h4>${chips}</div>
    ${note}
    <div class="card-actions">
      <button class="btn btn-sm btn-primary" data-act="check">${icon('check')}Sprawdzone</button>
      ${checks[b.id] ? `<button class="btn btn-sm" data-act="undo">${icon('undo')}Cofnij</button>` : ''}
      ${p.length ? `<button class="btn btn-sm" data-act="route">${icon('route')}Wyznacz trasę</button>` : ''}
      <span class="grow"></span>
      <button class="btn btn-sm btn-ghost" data-act="place" title="Ustaw pozycję na mapie">${icon('pin')}Ustaw pozycję</button>
      ${custom[b.id] ? `<button class="btn btn-sm btn-ghost" data-act="reset-pos">${icon('undo')}Domyślna</button>` : ''}
      <button class="btn btn-sm btn-ghost" data-act="note">${icon('note')}Notatka</button>
      <a class="btn btn-sm btn-ghost" href="${wiki(b.n)}" target="_blank" rel="noopener">${icon('external')}Wiki</a>
    </div>`;
}

const COMPASS = ['na wschód', 'na północny wschód', 'na północ', 'na północny zachód', 'na zachód', 'na południowy zachód', 'na południe', 'na południowy wschód'];
const compass = (dx, dy) => Math.hypot(dx, dy) < 4 ? 'w okolicy' : COMPASS[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8];
const plural = (n, one, few, many) => n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? few : many;
const tiles = n => `<b>${n}</b> ${plural(n, 'kratka', 'kratki', 'kratek')}`;
const floors = n => n === 1 ? 'piętro' : `${n} ${plural(n, 'piętro', 'piętra', 'pięter')}`;

/** Wskazówki słowne: odcinki na jednym piętrze + zmiany pięter (krótkie przejścia przez piętro łączone w jedno). */
function directions(r) {
  const S = r.segs, items = [];
  for (let i = 0; i < S.length;) {
    const sg = S[i], a = sg.pts[0], e = sg.pts[sg.pts.length - 1];
    const far = Math.hypot(e[0] - a[0], e[1] - a[1]) >= 6;
    const walkText = sg.n < 3 ? (i === 0 ? 'Na starcie' : 'Od razu')
      : far ? `Idź ok. ${tiles(sg.n)} ${compass(e[0] - a[0], e[1] - a[1])}` : `Przejdź kilka kratek`;
    let j = i + 1;
    const dir = j < S.length ? Math.sign(S[j].z - sg.z) : 0;
    while (j < S.length - 1 && S[j].n < 3 && Math.sign(S[j + 1].z - S[j].z) === dir) j++;
    let change = '';
    if (j < S.length) {
      const dz = S[j].z - sg.z;
      change = dz > 0 ? `zejdź ${floors(dz)} w dół na <b>${floorLabel(S[j].z)}</b>` : `wejdź ${floors(-dz)} w górę na <b>${floorLabel(S[j].z)}</b>`;
    }
    items.push({ i, z: sg.z, text: change ? `${walkText}, potem ${change}.` : `${walkText}.` });
    i = j;
  }
  return items;
}

function routeSection(ri, pinsOfBoss) {
  if (ri.html) return `<div class="card-sec"><h4>Trasa</h4><p class="card-text ${ri.kind === 'warn' ? 'warn' : ''}">${ri.html}</p></div>`;
  const r = ri.r, goal = pinsOfBoss[0], changes = r.segs.length - 1;
  const steps = directions(r).map(s => `<li><button data-act="leg" data-i="${s.i}"><span class="fl">${floorLabel(s.z)}</span><span>${s.text}</span></button></li>`).join('');
  const end = r.partial
    ? `<li class="gap"><button data-act="fly" data-i="0"><span class="fl">?</span><span>${r.left > 100
      ? `Dalej mapa nie zna drogi: boss jest jeszcze ok. ${tiles(r.left)} stąd${r.lastZ !== goal[2] ? `, na piętrze <b>${floorLabel(goal[2])}</b>` : ''}. Zwykle trzeba tam dopłynąć statkiem, wjechać windą albo wejść teleportem (czasem po queście).`
      : `Dalej mapa nie zna przejścia: zostaje ok. ${tiles(r.left)}${r.lastZ !== goal[2] ? ` i ${goal[2] > r.lastZ ? 'zejście' : 'wejście'} na <b>${floorLabel(goal[2])}</b>` : ''}. Szukaj w pobliżu dziury, liny, drabiny albo teleportu.`}</span></button></li>`
    : `<li class="end"><button data-act="fly" data-i="0"><span class="fl">${floorLabel(goal[2])}</span><span><b>Jesteś przy bossie</b> (${TYPE[goal[3]]}).</span></button></li>`;
  return `<div class="card-sec"><h4>Jak dojść</h4>
    <div class="route-meta"><span>Start: <b>${esc(ri.from)}</b></span><span>ok. ${tiles(r.steps)}</span><span>${changes ? `${changes} ${plural(changes, 'zmiana piętra', 'zmiany pięter', 'zmian pięter')}` : 'bez zmiany piętra'}</span>${r.partial ? '<span style="color:#fcd34d">trasa częściowa</span>' : ''}</div>
    <ol class="steps">${steps}${end}</ol>
    <p class="card-note">Kliknij krok, żeby zobaczyć go na mapie. Trasa nie zna wymagań (lina, łopata, quest, zamknięte drzwi), więc traktuj ją jako podpowiedź.</p></div>`;
}

function planCard() {
  return `<div class="card-sec" ${V.sel ? 'style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)"' : ''}>
    <h4 style="display:flex;justify-content:space-between;align-items:center">Kolejność · ${V.plan.length} bossów
      <button class="btn btn-ghost btn-sm" data-act="clear-plan">${icon('x')}Wyczyść</button></h4>
    <div class="chips">${V.plan.map((id, i) => `<button class="pchip ord ${id === V.sel ? 'cur' : ''}" data-act="plan" data-i="${i}" title="Dojście ${i ? 'z poprzedniego bossa' : 'ze startu'}"><span class="fl">${i + 1}</span>${esc(byId[id].n)} · ${floorLabel(pins(byId[id])[0][2])}</button>`).join('')}</div>
    <p class="card-note">Kliknij bossa, aby wyznaczyć dojście z poprzedniego punktu (pierwszy: ze startu).</p></div>`;
}

function updateHint() { $('#hint').hidden = V.touched || !$('#card').hidden; }

function place(bid) { V.placing = bid; V.placingStart = false; cv.classList.add('place'); renderCard(); if (isMobile()) setView('map'); }
function cancelPlace() { V.placing = null; V.placingStart = false; cv.classList.remove('place'); renderCard(); }

/* ---------- planowanie kolejności (najbliższy sąsiad) ---------- */
function planRoute() {
  const now = Date.now();
  const cand = BOSSES.filter(b => matches(b) && !isDone(b, now) && pins(b).length && pins(b)[0][3] !== 2);
  if (!cand.length) { toast('Brak bossów z pozycją do zaplanowania', 'err'); return; }
  const dist = (a, b) => { const p = pins(a)[0], q = pins(b)[0]; return Math.hypot(p[0] - q[0], p[1] - q[1]) + (p[2] !== q[2] ? 60 : 0); };
  let cur = (V.sel && cand.find(b => b.id === V.sel)) || cand[0];
  const left = cand.filter(b => b !== cur), order = [cur];
  while (left.length) { left.sort((a, b) => dist(cur, a) - dist(cur, b)); cur = left.shift(); order.push(cur); }
  V.plan = order.map(b => b.id);
  V.path = null; V.routeInfo = null;
  if (isMobile()) setView('map');
  renderCard();
  const p = pins(order[0])[0];
  fly(p[0], p[1], p[2], 0.8);
}

/* ---------- wyznaczanie drogi (Web Worker) ---------- */
let worker = null, reqId = 0, guideToken = 0;
const pending = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker('js/route-worker.js');
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    if (data.phase) { p.onPhase(data.phase); return; }
    pending.delete(data.id);
    data.error ? p.reject(data.error) : p.resolve(data.result);
  };
  worker.onerror = e => {
    e.preventDefault();
    for (const p of pending.values()) p.reject('load');
    pending.clear();
    worker.terminate();
    worker = null;
  };
  return worker;
}
function computeRoute(from, to, onPhase) {
  return new Promise((resolve, reject) => {
    let w;
    try { w = getWorker(); } catch { reject('load'); return; }
    const id = ++reqId;
    pending.set(id, { resolve, reject, onPhase });
    w.postMessage({ id, from, to });
  });
}

function setBusy(text) {
  $('#busy').hidden = !text;
  if (text) $('#busyText').textContent = text;
}

let routesPromise = null;
const loadRoutes = () => routesPromise ||= fetch('map/routes.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));

function decodeRoute(pre) {
  const segs = pre.g.map(([z, n, ...xy]) => {
    const pts = [];
    for (let i = 0; i < xy.length; i += 2) pts.push([xy[i], xy[i + 1]]);
    return { z, n, pts };
  });
  return { segs, steps: pre.s, partial: !!pre.p, left: pre.l, lastZ: segs[segs.length - 1].z };
}

function showRoute(bid, r, from, goal) {
  setBusy(null);
  const first = r.segs[0].pts[0];
  V.path = { segs: r.segs, start: { x: X0 + first[0], y: Y0 + first[1], z: r.segs[0].z }, boss: bid, partial: r.partial, goal };
  V.routeInfo = { boss: bid, from, r };
  renderCard();
  fit(r.segs[0]);
}

async function guide(bid, fromId = null) {
  const tok = ++guideToken, b = byId[bid], p = pins(b)[0];
  if (!p) { toast('Ten boss nie ma pozycji na mapie', 'err'); return; }
  const goal = { x: p[0], y: p[1], z: p[2] };
  const info = (html, extra = {}) => { V.routeInfo = { boss: bid, html, ...extra }; renderCard(); };

  // 1) trasa policzona z góry (map/routes.json): z miasta do domyślnej pozycji bossa
  if (!fromId && !custom[bid] && startChoice() !== 'custom') {
    const all = (await loadRoutes())[b.n];
    if (tok !== guideToken) return;
    const city = startChoice() === 'auto' ? all?.auto : startChoice();
    if (all?.[city]) { showRoute(bid, decodeRoute(all[city]), city, goal); return; }
  }

  // 2) liczenie na żywo w workerze
  let st;
  if (fromId) { const q = pins(byId[fromId])[0]; st = q && { x: q[0], y: q[1], z: q[2], name: byId[fromId].n }; }
  else st = startPt() || (startChoice() === 'auto' ? nearestCity(goal) : null);
  if (!st) { info('Najpierw wybierz punkt startu (u góry) albo kliknij start na mapie.', { kind: 'warn' }); return; }
  if (p[2] < FLOOR_MIN || st.z < FLOOR_MIN) { info('Ta trasa wychodzi poza obsługiwane piętra.', { kind: 'warn' }); return; }

  setBusy('Liczę trasę…');
  let r;
  try {
    r = await computeRoute({ x: st.x, y: st.y, z: st.z }, goal, phase => {
      if (tok === guideToken) setBusy(phase === 'loading' ? 'Wczytuję mapy przejścia (tylko za pierwszym razem)…' : 'Liczę trasę…');
    });
  } catch (err) {
    if (tok !== guideToken) return;
    setBusy(null);
    V.path = null;
    const msg = {
      load: 'Nie udało się wczytać danych trasy. Otwórz stronę przez GitHub Pages lub lokalny serwer (nie przez plik file://).',
      snap: 'Punkt startu lub bossa leży poza przejezdnym terenem. Ustaw start gdzie indziej.',
      nopath: `Nie znalazłem drogi do <b>${esc(b.n)}</b> z tego startu (np. inna wyspa, prom albo przejście, którego nie ma w danych). Wybierz start bliżej bossa.`,
    }[err] || 'Coś poszło nie tak przy liczeniu trasy.';
    info(msg, { kind: 'warn' });
    requestDraw();
    return;
  }
  if (tok !== guideToken) return;
  showRoute(bid, r, st.name || 'startu', goal);
}

/* ---------- lista ---------- */
function matches(b) {
  if (!shownBySpecial(b)) return false;
  const q = $('#q').value.trim().toLowerCase();
  return !q || b.n.toLowerCase().includes(q) || b.c.toLowerCase().includes(q);
}
const passesFilter = (b, now) => ui.filter === 'all' || (ui.filter === 'done') === isDone(b, now);

function bossRow(b, now) {
  const done = isDone(b, now), p = pins(b), s = checks[b.id];
  const fls = [...new Set(p.map(q => q[2]))].map(floorLabel).join(', ');
  const status = done
    ? `<span class="st-done">wraca za <span data-left="${esc(b.id)}">${fmtLeft(leftMs(b, now))}</span></span>`
    : '<span class="st-todo">do sprawdzenia</span>';
  const pos = p.length
    ? `<span class="dotsep">piętro ${fls}${custom[b.id] ? ' (twoja)' : ''}</span>`
    : '<span class="dotsep nopos">brak pozycji</span>';
  const who = s ? `<span class="dotsep">${esc(s.by)}${done ? '' : `, ${ago(now - s.t)}`}</span>` : '';
  const btn = done
    ? `<button class="check" data-act="undo" title="Cofnij sprawdzenie" aria-label="Cofnij sprawdzenie: ${esc(b.n)}">${icon('undo')}</button>`
    : `<button class="check" data-act="check" title="Oznacz jako sprawdzone" aria-label="Sprawdzone: ${esc(b.n)}">${icon('check')}</button>`;
  return `<div class="boss ${done ? 'done' : ''} ${b.sp ? 'sp' : ''} ${V.sel === b.id ? 'sel' : ''}" data-id="${esc(b.id)}">
    <button class="boss-hit" data-act="select" aria-label="Pokaż ${esc(b.n)} na mapie" aria-pressed="${V.sel === b.id}"></button>
    ${ring(b, now)}
    <div class="boss-body">
      <div class="boss-name">${esc(b.n)}${b.sp ? '<span class="tag">w nawiasie</span>' : ''}</div>
      <div class="boss-meta">${status}${pos}${who}</div>
      ${notes[b.id] ? `<div class="boss-note">${esc(notes[b.id])}</div>` : ''}
    </div>
    <div class="boss-actions">${btn}</div>
  </div>`;
}

let doneSignature = '';
function renderList() {
  const now = Date.now(), searching = !!$('#q').value.trim();
  const counts = { all: 0, todo: 0, done: 0 };
  let html = '';
  for (const c of Object.keys(DATA)) {
    const all = BOSSES.filter(b => b.c === c && matches(b));
    if (!all.length) continue;
    const doneN = all.filter(b => isDone(b, now)).length;
    counts.all += all.length; counts.done += doneN; counts.todo += all.length - doneN;
    const shown = all.filter(b => passesFilter(b, now));
    if (!shown.length) continue;
    const collapsed = !searching && ui.collapsed.includes(c);
    html += `<section class="group ${collapsed ? 'collapsed' : ''}" data-c="${esc(c)}">
      <button class="group-head" data-act="toggle" aria-expanded="${!collapsed}">${icon('chevron')}<span class="city">${esc(c)}</span>
        <span class="count" title="sprawdzone / wszystkie">${doneN}/${all.length}</span><span class="mini"><i style="width:${(doneN / all.length * 100).toFixed(1)}%"></i></span></button>
      <div class="group-body">${shown.map(b => bossRow(b, now)).join('')}</div></section>`;
  }
  $('#list').innerHTML = html || `<div class="empty"><b>Brak wyników</b>Zmień wyszukiwanie albo filtr.</div>`;
  for (const k in counts) document.querySelector(`[data-count="${k}"]`).textContent = counts[k];
  document.querySelectorAll('#filter [data-f]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.f === ui.filter)));
  renderProgress(now);
  doneSignature = BOSSES.map(b => isDone(b, now) ? 1 : 0).join('');
}

function renderProgress(now = Date.now()) {
  const pool = BOSSES.filter(shownBySpecial), done = pool.filter(b => isDone(b, now));
  $('#pDone').textContent = done.length;
  $('#pAll').textContent = pool.length;
  $('#pBar').style.width = (done.length / pool.length * 100).toFixed(1) + '%';
  const next = done.sort((a, b) => leftMs(a, now) - leftMs(b, now))[0];
  $('#pNext').innerHTML = next ? `najbliższy powrót: <b>${esc(next.n)}</b> za ${fmtLeft(leftMs(next, now))}` : 'wszystkie czekają na sprawdzenie';
}

/* Co 15 s: pełne odświeżenie tylko gdy któryś boss wrócił na listę, inaczej same liczniki. */
setInterval(() => {
  const now = Date.now();
  if (BOSSES.map(b => isDone(b, now) ? 1 : 0).join('') !== doneSignature) {
    renderList(); renderCard(); requestDraw();
    return;
  }
  document.querySelectorAll('[data-left]').forEach(el => { el.textContent = fmtLeft(leftMs(byId[el.dataset.left], now)); });
  document.querySelectorAll('[data-ring]').forEach(el => { el.style.setProperty('--p', (leftMs(byId[el.dataset.ring], now) / COOLDOWN).toFixed(3)); });
  renderProgress(now);
}, 15000);

/* ---------- akcje ---------- */
async function discord(text, hook = cfg.hook) {
  if (!hook) return false;
  try {
    const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, username: 'Nemesis Tracker' }) });
    if (!r.ok) { toast(`Discord: błąd ${r.status}`, 'err'); return false; }
    return true;
  } catch {
    toast('Discord: nie udało się wysłać', 'err');
    return false;
  }
}

const refresh = () => { renderList(); renderCard(); requestDraw(); };

async function check(bid) {
  const b = byId[bid];
  if (online) {
    const prev = checks[bid];
    checks[bid] = { t: Date.now() + clockSkew, by: me?.name || "ja" };
    refresh();
    try {
      const r = await apiFetch('/api/checks', { method: 'POST', body: JSON.stringify({ boss: bid }) });
      checks[bid] = { t: r.t, by: r.by };
      refresh();
      toast(`${b.n}: sprawdzony, wraca za 3h`);
    } catch {
      prev ? (checks[bid] = prev) : delete checks[bid];
      refresh();
    }
    return;
  }
  const who = cfg.nick || 'ktoś';
  checks[bid] = { t: Date.now(), by: who };
  store.set('checks', checks);
  refresh();
  toast(`${b.n}: sprawdzony, wraca za 3h`);
  discord(`✅ **${who}** sprawdził **${b.n}** (${b.c}). Następne sprawdzenie za 3h.`);
}

async function undo(bid) {
  const prev = checks[bid];
  delete checks[bid];
  refresh();
  if (online) {
    try { await apiFetch('/api/checks?boss=' + encodeURIComponent(bid), { method: 'DELETE' }); }
    catch { if (prev) checks[bid] = prev; refresh(); return; }
  } else store.set('checks', checks);
  toast('Cofnięto sprawdzenie');
}

/* ---------- tryb z serwerem: logowanie przez Discord, wspólne sprawdzenia ---------- */
let online = false, me = null, clockSkew = 0, pollTimer = 0;

class AuthError extends Error {}
async function apiFetch(path, init = {}) {
  let res;
  try {
    res = await fetch(API + path, { ...init, headers: { Authorization: 'Bearer ' + store.get('session', ''), 'Content-Type': 'application/json', ...init.headers } });
  } catch {
    setSync(false);
    toast('Brak połączenia z serwerem', 'err');
    throw new Error('network');
  }
  if (res.status === 401) { showGate('expired'); throw new AuthError(); }
  if (!res.ok) { toast(`Serwer: błąd ${res.status}`, 'err'); throw new Error(String(res.status)); }
  setSync(true);
  return res.json();
}
function setSync(ok) {
  const el = $('#cfg .sync');
  if (el) { el.classList.toggle('off', !ok); el.title = ok ? 'Połączono z serwerem' : 'Brak połączenia z serwerem'; }
}

async function pullChecks() {
  if (!online || document.hidden) return;
  try {
    const r = await apiFetch('/api/checks');
    clockSkew = r.now - Date.now();
    for (const k of Object.keys(checks)) delete checks[k];
    Object.assign(checks, r.checks);
    refresh();
  } catch { /* komunikat już był */ }
}

const GATE_ERRORS = {
  no_role: () => `Nie masz rangi ${esc(CONFIG.roleName)} na serwerze Discord. Poproś kogoś z ekipy o nadanie rangi i zaloguj się jeszcze raz.`,
  not_member: () => 'Nie jesteś na naszym serwerze Discord. Dołącz do niego i zaloguj się jeszcze raz.',
  cancelled: () => 'Logowanie przerwane.',
  expired: () => 'Sesja wygasła, zaloguj się ponownie.',
  state: () => 'Logowanie trwało za długo albo zostało otwarte w innej karcie. Spróbuj jeszcze raz.',
  discord: () => 'Discord nie odpowiedział poprawnie. Spróbuj za chwilę.',
};
function showGate(err) {
  online = false;
  clearInterval(pollTimer);
  if (err === 'expired') store.set('session', '');
  $('#gateRole').textContent = CONFIG.roleName;
  $('#gateErr').hidden = !err;
  if (err) $('#gateErr').innerHTML = (GATE_ERRORS[err] || (() => 'Nie udało się zalogować.'))();
  $('#gate').hidden = false;
  $('#app').inert = true;
}
$('#login').onclick = () => {
  const back = location.origin + location.pathname + location.search;
  location.href = `${API}/auth/login?return=${encodeURIComponent(back)}`;
};

async function startOnline() {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.has('session') || hash.has('auth_error')) {
    if (hash.get('session')) store.set('session', hash.get('session'));
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (hash.get('auth_error')) { showGate(hash.get('auth_error')); return; }
  if (!store.get('session', '')) { showGate(); return; }
  try { me = await apiFetch('/api/me'); } catch { if (!$('#gate').hidden) return; }
  online = true;
  $('#app').classList.add('online');
  $('#dlg').classList.add('online');
  $('#app').inert = false;
  $('#gate').hidden = true;
  $('#account').hidden = false;
  if (me) {
    $('#accName').textContent = me.name;
    $('#accAvatar').src = me.avatar || '';
    $('#cfg').innerHTML = (me.avatar ? `<img class="avatar" src="${esc(me.avatar)}" alt="">` : icon('settings')) + '<span class="sync"></span>';
    $('#cfg').classList.remove('btn-icon');
    $('#cfg').title = `${me.name} · ustawienia`;
  }
  await pullChecks();
  pollTimer = setInterval(pullChecks, (CONFIG.pollSeconds || 20) * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pullChecks(); });
}
$('#logout').onclick = () => { store.set('session', ''); $('#dlg').close('cancel'); showGate(); };

function openNote(bid) {
  const dlg = $('#noteDlg');
  dlg.dataset.id = bid;
  $('#noteName').textContent = byId[bid].n;
  $('#noteText').value = notes[bid] || '';
  $('#noteDel').hidden = !notes[bid];
  dlg.showModal();
}
$('#noteDlg').addEventListener('close', e => {
  const dlg = e.target, bid = dlg.dataset.id, v = $('#noteText').value.trim();
  if (dlg.returnValue === 'save') v ? (notes[bid] = v) : delete notes[bid];
  else if (dlg.returnValue === 'delete') delete notes[bid];
  else return;
  store.set('notes', notes);
  renderList(); renderCard();
});

const actions = {
  select: bid => (V.sel === bid && !V.placing ? deselect() : select(bid)),
  check, undo,
  note: openNote,
  place,
  'reset-pos': bid => { delete custom[bid]; store.set('custom', custom); renderFloors(); select(bid, { auto: false }); },
  route: bid => guide(bid),
  fly: (bid, el) => { const q = pins(byId[bid])[+el.dataset.i]; fly(q[0], q[1], q[2], 2.2); },
  leg: (bid, el) => { const sg = V.path?.segs[+el.dataset.i]; if (sg) fit(sg); },
  close: deselect,
  'cancel-place': cancelPlace,
  'clear-plan': () => { V.plan = []; renderCard(); requestDraw(); },
  plan: (bid, el) => {
    const i = +el.dataset.i, id = V.plan[i];
    select(id, { auto: false, scroll: true });
    guide(id, i ? V.plan[i - 1] : null);
  },
  toggle: (bid, el) => {
    const c = el.closest('.group').dataset.c, i = ui.collapsed.indexOf(c);
    i < 0 ? ui.collapsed.push(c) : ui.collapsed.splice(i, 1);
    saveUi();
    el.closest('.group').classList.toggle('collapsed');
    el.setAttribute('aria-expanded', String(i >= 0));
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || !actions[el.dataset.act]) return;
  const bid = el.closest('.boss')?.dataset.id ?? V.sel;
  actions[el.dataset.act](bid, el);
});

/* ---------- pasek narzędzi, ustawienia, widok mobilny ---------- */
function setView(view) {
  $('#app').dataset.view = view;
  if (view === 'map') requestDraw();
}
document.querySelectorAll('.tabbar [data-view]').forEach(b => { b.onclick = () => setView(b.dataset.view); });

$('#q').addEventListener('input', renderList);
$('#filter').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; ui.filter = b.dataset.f; saveUi(); renderList(); };
$('#sp').checked = ui.special;
$('#sp').onchange = () => { ui.special = $('#sp').checked; saveUi(); renderList(); requestDraw(); };
$('#auto').checked = ui.auto;
$('#auto').onchange = () => { ui.auto = $('#auto').checked; saveUi(); if (ui.auto && V.sel && pins(byId[V.sel]).length) guide(V.sel); };
$('#route').onclick = planRoute;

const startSel = $('#start');
startSel.innerHTML = '<option value="auto">Najbliższe miasto</option>'
  + STARTS.map(c => `<option value="${esc(c[0])}">${esc(c[0])}</option>`).join('')
  + '<option value="custom">Własny punkt (kliknij na mapie)</option>';
startSel.value = startChoice();
if (startSel.selectedIndex < 0) startSel.value = 'auto';
startSel.onchange = () => {
  const c = startSel.value;
  store.set('start', c);
  V.path = null; V.routeInfo = null;
  if (c === 'custom' && !store.get('cstart', null)) {
    V.placingStart = true; V.placing = null;
    cv.classList.add('place');
    if (isMobile()) setView('map');
    renderCard(); requestDraw();
    return;
  }
  const s = startPt();
  if (s && !V.sel) fly(s.x, s.y, s.z, 1.2);
  if (V.sel && ui.auto && pins(byId[V.sel]).length) guide(V.sel); else { renderCard(); requestDraw(); }
};

const dlg = $('#dlg');
$('#cfg').onclick = () => { $('#nick').value = cfg.nick; $('#hook').value = cfg.hook; dlg.showModal(); };
dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save') return;
  cfg = { nick: $('#nick').value.trim(), hook: $('#hook').value.trim() };
  store.set('cfg', cfg);
  toast('Zapisano ustawienia');
});
$('#test').onclick = async () => {
  const hook = $('#hook').value.trim();
  if (!hook) { toast('Wklej najpierw URL webhooka', 'err'); return; }
  if (await discord('🔔 Test połączenia z Nemesis Tracker', hook)) toast('Wysłano test na Discorda');
};
$('#exp').onclick = () => {
  navigator.clipboard?.writeText(JSON.stringify(custom, null, 1))
    .then(() => toast('Skopiowano pozycje do schowka'), () => toast('Nie udało się skopiować', 'err'));
};
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close('cancel'); });

document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if (e.key === '/' && !typing) { e.preventDefault(); if (isMobile()) setView('list'); $('#q').focus(); }
  else if (e.key === 'Escape') {
    if (typing && e.target.id === 'q' && e.target.value) return;
    if (V.placing || V.placingStart) cancelPlace();
    else if (V.sel) deselect();
  }
});

/* ---------- start ---------- */
renderFloors();
renderList();
renderCard();
if (API) startOnline();
