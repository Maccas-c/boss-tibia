/* Testy API bez Cloudflare: Node 20+ (fetch, crypto.subtle), D1 i Discord podmienione. Uruchom: node --test server/test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const APP = 'https://maccas-c.github.io/boss-tibia/';
const API = 'https://api.example.workers.dev';
const HUNTER = '111', OTHER = '999';

function fakeD1() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async run() {
          if (sql.startsWith('CREATE')) return { meta: {} };
          if (sql.startsWith('INSERT')) { rows.set(args[0], { boss: args[0], t: args[1], by_name: args[2], by_id: args[3] }); return { meta: { changes: 1 } }; }
          if (sql.startsWith('DELETE')) { const had = rows.delete(args[0]); return { meta: { changes: had ? 1 : 0 } }; }
          throw new Error('sql ' + sql);
        },
        async first() { return rows.get(args[0]) || null; },
        async all() { return { results: [...rows.values()] }; },
      };
      return stmt;
    },
  };
}

function setup({ roles = [HUNTER], member = true, webhook = 'https://discord.test/webhook' } = {}) {
  const env = {
    DISCORD_CLIENT_ID: 'cid', DISCORD_CLIENT_SECRET: 'csecret', DISCORD_GUILD_ID: 'g1', DISCORD_ROLE_IDS: `${HUNTER},222`,
    APP_URL: APP, APP_ORIGINS: 'https://maccas-c.github.io,http://localhost:8000', SESSION_SECRET: 'x'.repeat(40),
    DISCORD_WEBHOOK_URL: webhook, DB: fakeD1(), DISCORD_API: 'https://discord.test/api', DISCORD_WEB: 'https://discord.test',
  };
  const posts = [];
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    if (url === 'https://discord.test/api/oauth2/token') {
      assert.match(init.headers.Authorization, /^Basic /);
      return new Response(JSON.stringify({ access_token: 'at' }), { status: 200 });
    }
    if (url === 'https://discord.test/api/users/@me/guilds/g1/member') {
      assert.equal(init.headers.Authorization, 'Bearer at');
      if (!member) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify({ nick: 'Knight *Maciek*', roles, user: { id: '42', username: 'maciek', avatar: 'abc' } }), { status: 200 });
    }
    if (url === webhook) { posts.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    throw new Error('unexpected fetch ' + url);
  };
  return { env, posts };
}

const call = (env, path, init = {}) => worker.fetch(new Request(API + path, init), env);

async function loginFlow(env, ret = APP) {
  const r1 = await call(env, '/auth/login?return=' + encodeURIComponent(ret));
  assert.equal(r1.status, 302);
  const auth = new URL(r1.headers.get('Location'));
  assert.equal(auth.origin + auth.pathname, 'https://discord.test/oauth2/authorize');
  assert.equal(auth.searchParams.get('scope'), 'identify guilds.members.read');
  assert.equal(auth.searchParams.get('redirect_uri'), API + '/auth/callback');
  const cookie = r1.headers.get('Set-Cookie').split(';')[0];
  const r2 = await call(env, `/auth/callback?code=c&state=${encodeURIComponent(auth.searchParams.get('state'))}`, { headers: { Cookie: cookie } });
  assert.equal(r2.status, 302);
  const loc = new URL(r2.headers.get('Location'));
  return { loc, params: new URLSearchParams(loc.hash.slice(1)) };
}

async function session(env) {
  const { params } = await loginFlow(env);
  return { Authorization: 'Bearer ' + params.get('session') };
}

test('Hunter loguje się i dostaje sesję z nickiem z serwera', async () => {
  const { env } = setup();
  const { loc, params } = await loginFlow(env);
  assert.equal(loc.origin + loc.pathname, APP);
  const me = await (await call(env, '/api/me', { headers: { Authorization: 'Bearer ' + params.get('session') } })).json();
  assert.equal(me.name, 'Knight *Maciek*');
  assert.equal(me.id, '42');
});

test('bez rangi Hunter: no_role, spoza serwera: not_member', async () => {
  let { env } = setup({ roles: [OTHER] });
  assert.equal((await loginFlow(env)).params.get('auth_error'), 'no_role');
  ({ env } = setup({ member: false }));
  assert.equal((await loginFlow(env)).params.get('auth_error'), 'not_member');
});

test('powrót tylko na dozwoloną stronę (token nie wycieka na obcy adres)', async () => {
  const { env } = setup();
  const { loc } = await loginFlow(env, 'https://evil.example/steal');
  assert.equal(loc.origin + loc.pathname, APP);
  const ok = await loginFlow(env, 'http://localhost:8000/index.html?x=1');
  assert.equal(ok.loc.origin + ok.loc.pathname, 'http://localhost:8000/index.html');
});

test('callback bez ciasteczka albo z podrobionym state jest odrzucany', async () => {
  const { env } = setup();
  const r1 = await call(env, '/auth/login');
  const state = new URL(r1.headers.get('Location')).searchParams.get('state');
  const noCookie = await call(env, `/auth/callback?code=c&state=${encodeURIComponent(state)}`);
  assert.match(noCookie.headers.get('Location'), /auth_error=state/);
  const forged = await call(env, '/auth/callback?code=c&state=abc.def', { headers: { Cookie: 'tt_oauth=x' } });
  assert.match(forged.headers.get('Location'), /auth_error=state/);
});

test('API bez sesji albo z podrobioną sesją: 401', async () => {
  const { env } = setup();
  assert.equal((await call(env, '/api/checks')).status, 401);
  const { Authorization } = await session(env);
  const [body, sig] = Authorization.slice(7).split('.');
  const fake = Buffer.from(JSON.stringify({ sub: '1', name: 'x', exp: Date.now() + 1e9 })).toString('base64url');
  assert.equal((await call(env, '/api/checks', { headers: { Authorization: `Bearer ${fake}.${sig}` } })).status, 401);
  assert.equal((await call(env, '/api/checks', { headers: { Authorization: `Bearer ${body}.${sig}` } })).status, 200);
});

test('sprawdzenie: zapis dla całej ekipy + wiadomość na Discordzie bez pingów; cofnięcie', async () => {
  const { env, posts } = setup();
  const h = await session(env);
  const res = await call(env, '/api/checks', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ boss: 'Thais|Frog Prince' }) });
  assert.equal(res.status, 200);
  const list = await (await call(env, '/api/checks', { headers: h })).json();
  assert.equal(list.checks['Thais|Frog Prince'].by, 'Knight *Maciek*');
  assert.equal(posts.length, 1);
  assert.match(posts[0].content, /^✅ \*\*Knight \\\*Maciek\\\*\*\* sprawdził \*\*Frog Prince\*\* \(Thais\)\. Następne sprawdzenie <t:\d+:R>\.$/);
  assert.deepEqual(posts[0].allowed_mentions, { parse: [] });
  // drugi klik w ciągu minuty nie spamuje
  await call(env, '/api/checks', { method: 'POST', headers: h, body: JSON.stringify({ boss: 'Thais|Frog Prince' }) });
  assert.equal(posts.length, 1);
  const del = await call(env, '/api/checks?boss=' + encodeURIComponent('Thais|Frog Prince'), { method: 'DELETE', headers: h });
  assert.equal(del.status, 200);
  assert.equal(posts.length, 2);
  assert.match(posts[1].content, /cofnął sprawdzenie \*\*Frog Prince\*\*/);
  assert.deepEqual((await (await call(env, '/api/checks', { headers: h })).json()).checks, {});
});

test('zły boss: 400', async () => {
  const { env } = setup();
  const h = await session(env);
  for (const boss of ['', 'bez kreski', 'a|b|c', 'x|' + 'y'.repeat(80), 42]) {
    const r = await call(env, '/api/checks', { method: 'POST', headers: h, body: JSON.stringify({ boss }) });
    assert.equal(r.status, 400, String(boss));
  }
});

test('CORS tylko dla strony trackera', async () => {
  const { env } = setup();
  const pre = await call(env, '/api/checks', { method: 'OPTIONS', headers: { Origin: 'https://maccas-c.github.io' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://maccas-c.github.io');
  assert.match(pre.headers.get('Access-Control-Allow-Headers'), /Authorization/);
  const evil = await call(env, '/api/checks', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.headers.get('Access-Control-Allow-Origin'), null);
});

test('bez webhooka sprawdzenie dalej działa', async () => {
  const { env } = setup({ webhook: '' });
  const h = await session(env);
  const r = await call(env, '/api/checks', { method: 'POST', headers: h, body: JSON.stringify({ boss: 'Zao|Dreadmaw' }) });
  assert.equal(r.status, 200);
});
