# Serwer: logowanie przez Discorda i wspólne sprawdzenia

Bez serwera tracker działa lokalnie: każdy ma swoje sprawdzenia w przeglądarce i sam wkleja webhook.
Z serwerem:

- strona wpuszcza tylko osoby z wybraną rangą (np. **Hunter**) na Waszym serwerze Discord,
- sprawdzenia są wspólne: kliknięcie „Sprawdzone” widzi od razu cała ekipa (odświeżanie co 20 s),
- wiadomość na kanał wysyła serwer: „✅ **Nick** sprawdził **Boss** (Miasto). Następne sprawdzenie za 3 godziny”, a przy cofnięciu „↩️ … cofnął sprawdzenie”. URL webhooka nie trafia do przeglądarek.

Serwer to Cloudflare Worker z bazą D1. Darmowy plan Cloudflare w zupełności wystarcza.

## Jednorazowa konfiguracja (ok. 15 minut)

### 1. Aplikacja Discord
1. https://discord.com/developers/applications → **New Application** (np. „Nemesis Tracker”).
2. **OAuth2** → skopiuj **Client ID** i **Client Secret** (Reset Secret).
3. **OAuth2 → Redirects** → dodaj `https://nemesis-tracker-api.<twoj-subdomena>.workers.dev/auth/callback`.
   Dokładny adres pokaże `wrangler deploy` w kroku 3; możesz go dopisać po pierwszym deployu.

Bot nie jest potrzebny. Logowanie prosi tylko o nick i role na Waszym serwerze (`identify`, `guilds.members.read`).

### 2. ID serwera, rangi i webhook
1. Discord → Ustawienia użytkownika → Zaawansowane → **Tryb dewelopera**: włącz.
2. Prawy klik na ikonę serwera → **Kopiuj ID serwera**.
3. Ustawienia serwera → Role → prawy klik na **Hunter** → **Kopiuj ID roli** (kilka rang: ID po przecinku).
4. Kanał na wiadomości → Edytuj kanał → Integracje → Webhooki → **Nowy webhook** → Kopiuj URL.

### 3. Cloudflare
```bash
cd server
npx wrangler login
npx wrangler d1 create nemesis-tracker        # wklej database_id do wrangler.toml
```
Uzupełnij `wrangler.toml`: `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, `DISCORD_ROLE_IDS`, `APP_URL`, `APP_ORIGINS`, `database_id`. Potem:
```bash
npx wrangler secret put DISCORD_CLIENT_SECRET   # z kroku 1
npx wrangler secret put DISCORD_WEBHOOK_URL     # z kroku 2
openssl rand -base64 48 | npx wrangler secret put SESSION_SECRET
npx wrangler deploy
```
Tabela w bazie zakłada się sama przy pierwszym zapytaniu.

### 4. Strona
W `js/config.js` wpisz adres z `wrangler deploy`:
```js
api: 'https://nemesis-tracker-api.<twoj-subdomena>.workers.dev',
roleName: 'Hunter',
```
Commit + push na `main`, a GitHub Pages wdroży resztę.

## Jak to działa
- `GET /auth/login` → Discord → `GET /auth/callback`: serwer sprawdza, czy masz rangę z `DISCORD_ROLE_IDS`, i oddaje stronie podpisaną sesję (domyślnie ważna 12 h, `SESSION_HOURS`). Powrót jest możliwy tylko na adresy z `APP_ORIGINS`.
- `GET /api/checks`, `POST /api/checks {boss}`, `DELETE /api/checks?boss=…`: wspólna lista. Każde wywołanie wymaga sesji, inaczej 401.
- Ponowne kliknięcie „Sprawdzone” w ciągu minuty nie wysyła drugiej wiadomości. Wiadomości nie pingują nikogo (`allowed_mentions` puste).
- Zabranie komuś rangi działa od jego następnego logowania (najpóźniej po `SESSION_HOURS`). Natychmiast wszystkich wylogujesz, zmieniając `SESSION_SECRET`.
- Notatki i własne pozycje bossów zostają w przeglądarce każdego z osobna.

## Testy
```bash
cd server && npm test     # Node 20+, bez Cloudflare: D1 i Discord są podmienione
```
Lokalnie z prawdziwym Workerem: `npx wrangler dev` (sekrety w `server/.dev.vars`, np. `SESSION_SECRET=...`).
