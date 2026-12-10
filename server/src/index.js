/* Nemesis Tracker API: Cloudflare Worker + D1.
 *
 * - logowanie przez Discord OAuth2; wpuszcza tylko członków serwera z jedną z rang z DISCORD_ROLE_IDS (np. Hunter),
 * - wspólna lista sprawdzeń dla całej ekipy (tabela checks w D1),
 * - wiadomość na kanał Discorda przy sprawdzeniu / cofnięciu (webhook trzymany tylko tutaj, jako sekret).
 *
 * Zmienne (wrangler.toml [vars]): DISCORD_CLIENT_ID, DISCORD_GUILD_ID, DISCORD_ROLE_IDS (po przecinku),
 *   APP_URL (adres strony), APP_ORIGINS (dozwolone originy po przecinku), SESSION_HOURS (domyślnie 12).
 * Sekrety (wrangler secret put): DISCORD_CLIENT_SECRET, SESSION_SECRET, DISCORD_WEBHOOK_URL (opcjonalnie).
 * Wiązanie D1: DB.
 */

const COOLDOWN_MS = 3 * 60 * 60 * 1000;
const REPOST_MS = 60 * 1000; // ponowne kliknięcie w ciągu minuty nie spamuje kanału
const BOSS_RE = /^[^|\n\r]{1,40}\|[^|\n\r]{1,60}$/;
const enc = new TextEncoder();

/* ---------- pomocnicze ---------- */
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = obj => b64url(enc.encode(JSON.stringify(obj)));
const fromB64urlJson = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function sign(secret, payload) {
  const body = b64urlJson(payload);
  return `${body}.${await hmac(secret, body)}`;
}
async function verify(secret, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !safeEqual(sig, await hmac(secret, body))) return null;
  try {
    const p = fromB64urlJson(body);
    return p.exp && p.exp > Date.now() ? p : null;
  } catch { return null; }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}
const redirect = (url, headers = {}) => new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store', ...headers } });
const discordApi = env => env.DISCORD_API || 'https://discord.com/api/v10';
const discordWeb = env => env.DISCORD_WEB || 'https://discord.com';

function cors(env, req) {
  const origin = req.headers.get('Origin');
  if (!origin || !list(env.APP_ORIGINS).includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** Adres powrotu tylko na dozwolony origin, inaczej token sesji mógłby trafić na obcą stronę. */
function safeReturn(env, raw) {
  try {
    const u = new URL(raw);
    if (list(env.APP_ORIGINS).includes(u.origin)) { u.hash = ''; return u.toString(); }
  } catch { /* zły URL */ }
  return env.APP_URL;
}
const back = (url, params) => `${url}#${new URLSearchParams(params)}`;

let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS checks (boss TEXT PRIMARY KEY, t INTEGER NOT NULL, by_name TEXT NOT NULL, by_id TEXT NOT NULL)').run();
  schemaReady = true;
}

const mdEscape = s => String(s).replace(/([\\*_~`|>\[\]])/g, '\\$1');
async function postDiscord(env, content) {
  if (!env.DISCORD_WEBHOOK_URL) return;
  try {
    await fetch(env.DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, username: 'Nemesis Tracker', allowed_mentions: { parse: [] } }),
    });
  } catch { /* brak wiadomości nie blokuje sprawdzenia */ }
}
const bossLabel = id => { const [city, raw] = id.split('|'); return { name: raw.replace(/[()]/g, ''), city }; };

/* ---------- logowanie ---------- */
async function login(req, env) {
  const url = new URL(req.url);
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(18)));
  const state = await sign(env.SESSION_SECRET, { n: nonce, r: safeReturn(env, url.searchParams.get('return')), exp: Date.now() + 10 * 60 * 1000 });
  const auth = new URL(`${discordWeb(env)}/oauth2/authorize`);
  auth.search = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    response_type: 'code',
    redirect_uri: `${url.origin}/auth/callback`,
    scope: 'identify guilds.members.read',
    state,
    prompt: 'none',
  });
  return redirect(auth.toString(), { 'Set-Cookie': `tt_oauth=${nonce}; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600` });
}

async function callback(req, env) {
  const url = new URL(req.url);
  const st = await verify(env.SESSION_SECRET, url.searchParams.get('state'));
  const cookie = /(?:^|;\s*)tt_oauth=([^;]+)/.exec(req.headers.get('Cookie') || '')?.[1];
  const clear = { 'Set-Cookie': 'tt_oauth=; Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0' };
  if (!st || !cookie || !safeEqual(cookie, st.n)) return redirect(back(env.APP_URL, { auth_error: 'state' }), clear);
  const ret = safeReturn(env, st.r);
  if (url.searchParams.get('error')) return redirect(back(ret, { auth_error: 'cancelled' }), clear);

  const tokenRes = await fetch(`${discordApi(env)}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(`${env.DISCORD_CLIENT_ID}:${env.DISCORD_CLIENT_SECRET}`) },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: `${url.origin}/auth/callback` }),
  });
  if (!tokenRes.ok) return redirect(back(ret, { auth_error: 'discord' }), clear);
  const { access_token: accessToken } = await tokenRes.json();

  const memberRes = await fetch(`${discordApi(env)}/users/@me/guilds/${env.DISCORD_GUILD_ID}/member`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (memberRes.status === 404) return redirect(back(ret, { auth_error: 'not_member' }), clear);
  if (!memberRes.ok) return redirect(back(ret, { auth_error: 'discord' }), clear);
  const member = await memberRes.json();
  const allowed = list(env.DISCORD_ROLE_IDS);
  if (!(member.roles || []).some(r => allowed.includes(r))) return redirect(back(ret, { auth_error: 'no_role' }), clear);

  const u = member.user || {};
  const avatar = member.avatar
    ? `https://cdn.discordapp.com/guilds/${env.DISCORD_GUILD_ID}/users/${u.id}/avatars/${member.avatar}.png?size=64`
    : u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : '';
  const hours = Number(env.SESSION_HOURS) || 12;
  const session = await sign(env.SESSION_SECRET, {
    sub: String(u.id),
    name: String(member.nick || u.global_name || u.username || 'Hunter').slice(0, 40),
    av: avatar,
    exp: Date.now() + hours * 3600 * 1000,
  });
  return redirect(back(ret, { session }), clear);
}

/* ---------- API ---------- */
async function api(req, env, path) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const user = await verify(env.SESSION_SECRET, token);
  if (!user) return json({ error: 'unauthorized' }, 401);
  await ensureSchema(env.DB);

  if (path === '/api/me' && req.method === 'GET') return json({ id: user.sub, name: user.name, avatar: user.av, exp: user.exp });

  if (path === '/api/checks' && req.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT boss, t, by_name FROM checks').all();
    const checks = {};
    for (const r of results) checks[r.boss] = { t: r.t, by: r.by_name };
    return json({ now: Date.now(), checks });
  }

  if (path === '/api/checks' && req.method === 'POST') {
    let boss;
    try { ({ boss } = await req.json()); } catch { /* zły JSON */ }
    if (typeof boss !== 'string' || !BOSS_RE.test(boss)) return json({ error: 'bad_boss' }, 400);
    const now = Date.now();
    const prev = await env.DB.prepare('SELECT t FROM checks WHERE boss = ?').bind(boss).first();
    await env.DB.prepare('INSERT INTO checks (boss, t, by_name, by_id) VALUES (?, ?, ?, ?) ON CONFLICT(boss) DO UPDATE SET t = excluded.t, by_name = excluded.by_name, by_id = excluded.by_id')
      .bind(boss, now, user.name, user.sub).run();
    if (!prev || now - prev.t > REPOST_MS) {
      const b = bossLabel(boss);
      await postDiscord(env, `✅ **${mdEscape(user.name)}** sprawdził **${mdEscape(b.name)}** (${mdEscape(b.city)}). Następne sprawdzenie <t:${Math.floor((now + COOLDOWN_MS) / 1000)}:R>.`);
    }
    return json({ boss, t: now, by: user.name });
  }

  if (path === '/api/checks' && req.method === 'DELETE') {
    const boss = new URL(req.url).searchParams.get('boss') || '';
    if (!BOSS_RE.test(boss)) return json({ error: 'bad_boss' }, 400);
    const { meta } = await env.DB.prepare('DELETE FROM checks WHERE boss = ?').bind(boss).run();
    if (meta?.changes) {
      const b = bossLabel(boss);
      await postDiscord(env, `↩️ **${mdEscape(user.name)}** cofnął sprawdzenie **${mdEscape(b.name)}** (${mdEscape(b.city)}).`);
    }
    return json({ ok: true });
  }

  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
    const c = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
    try {
      if (path === '/auth/login') return await login(req, env);
      if (path === '/auth/callback') return await callback(req, env);
      if (path.startsWith('/api/')) {
        const res = await api(req, env, path);
        for (const [k, v] of Object.entries(c)) res.headers.set(k, v);
        return res;
      }
      if (path === '/') return redirect(env.APP_URL);
      return json({ error: 'not_found' }, 404, c);
    } catch (e) {
      console.error(e);
      return json({ error: 'server' }, 500, c);
    }
  },
};
