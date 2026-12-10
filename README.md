# Tibia Nemesis Tracker

Lista bossów nemesis w Tibii z podziałem na miasta. Przy każdym bossie klikasz **Sprawdzone** – boss dostaje 3-godzinny licznik, a po jego upływie wraca na listę „do sprawdzenia”. Przy każdym sprawdzeniu aplikacja może wysłać wiadomość na kanał Discorda przez webhook.

## Uruchomienie lokalnie
Bez instalowania czegokolwiek: `python3 -m http.server` w katalogu repo i wejdź na `http://localhost:8000`.
Samo otwarcie `index.html` z dysku też działa (lista, liczniki, mapa), ale bez tras.

## Struktura
- `index.html`: układ strony i ikony (SVG).
- `css/app.css`: wygląd (ciemny motyw, układ desktop / telefon).
- `js/config.js`: adres serwera (logowanie przez Discorda) i nazwa rangi.
- `js/data.js`: bossy, miasta, pozycje na mapie i punkty startowe. Tu dopisujesz nowych bossów.
- `js/app.js`: lista, liczniki, mapa, trasa, Discord.
- `js/route-core.js`: silnik trasy (A*), wspólny dla przeglądarki i narzędzi.
- `js/route-worker.js`: liczenie trasy na żywo w tle (Web Worker).
- `map/`: mapy pięter, mapy przejścia, przejścia między piętrami i policzone trasy.
- `tools/`: przeliczanie `links-extra.json` i `routes.json`.
- `server/`: Cloudflare Worker: logowanie przez Discorda, ranga, wspólne sprawdzenia, wiadomości na kanał.

## Skróty
- `/`: szukaj, `Esc`: zamknij kartę bossa.
- Na mapie (po kliknięciu w nią): strzałki przesuwają, `+` / `−` przybliżają, `PageUp` / `PageDown` zmieniają piętro.
- Na telefonie: dwa palce przybliżają mapę, a dolny pasek przełącza Lista / Mapa.

## Hosting na GitHub Pages
1. Utwórz repozytorium na GitHubie (np. `tibia-nemesis`) i wrzuć do niego te pliki:
   ```
   git init && git add . && git commit -m "init"
   git branch -M main
   git remote add origin https://github.com/TWOJ_LOGIN/tibia-nemesis.git
   git push -u origin main
   ```
2. W repo: **Settings → Pages → Source: GitHub Actions**.
3. Workflow `.github/workflows/pages.yml` wdroży stronę. Adres: `https://TWOJ_LOGIN.github.io/tibia-nemesis/`

## Discord i dostęp tylko dla rangi (np. Hunter)
Są dwa tryby, przełączane w `js/config.js`:

- **Z serwerem** (`api` ustawione): wejście tylko przez **Zaloguj przez Discord** i tylko dla osób z wybraną rangą na Waszym serwerze. Sprawdzenia są wspólne dla całej ekipy, a wiadomość „✅ Nick sprawdził Boss (Miasto)” wysyła na kanał serwer, więc webhook nie wycieka. Konfiguracja krok po kroku: [`server/README.md`](server/README.md) (Cloudflare Worker + D1, darmowy plan).
- **Lokalny** (`api: ''`, domyślnie): każdy ma sprawdzenia w swojej przeglądarce, a webhook i nick wpisuje w ustawieniach (ikona w prawym górnym rogu).

Repozytorium i strona na GitHub Pages są publiczne: kod i mapy może zobaczyć każdy. Ranga chroni listę sprawdzeń, logowanie i wysyłanie na kanał.

## Interaktywna mapa
- Kliknij bossa na liście, a mapa przeleci do jego pozycji i przełączy odpowiednie piętro (0 = parter, − = podziemia).
- Piny są pomarańczowe (do sprawdzenia) lub zielone (sprawdzone). Kliknij pin, aby wybrać bossa.
- **Zaplanuj kolejność** układa kolejność bossów do sprawdzenia (najbliższy sąsiad) i rysuje ją na mapie.
- Dla bossów bez współrzędnych użyj **Ustaw pozycję**. Własne pozycje zapisują się w przeglądarce, a **Kopiuj moje pozycje** (w ustawieniach) eksportuje je do JSON.
- Mapy pięter i współrzędne pochodzą z projektu [tibia-map-data](https://github.com/tibiamaps/tibia-map-data) (TibiaMaps). Dane są w `map/` i w obiekcie `POS` w `js/data.js`.

## Jak dojść do bossa
- **Start** domyślnie to **Najbliższe miasto**: trasa idzie z tego miasta, z którego dojście jest najlepsze. Możesz też wybrać konkretne miasto albo własny punkt kliknięty na mapie.
- Karta bossa pokazuje kroki, np. „Idź ok. 106 kratek na północ, potem zejdź piętro w dół na −1”. Kliknięcie kroku pokazuje go na mapie, a różowa linia rysuje całą drogę (↑ ↓ to zmiany pięter).
- Trasy z miast są policzone z góry (`map/routes.json`) i pokazują się od razu. Przy własnym starcie, własnej pozycji bossa albo dojściu boss → boss trasa liczy się na żywo w przeglądarce (Web Worker).
- Przejścia między piętrami: `map/links.json` oraz `map/links-extra.json` (schody, dziury, drabiny i liny odczytane z żółtych pól minimapy i ze znaczników tibia-map-data).
- Gdzie mapa nie zna przejścia (teleport, quest, lewitacja w nieznanym miejscu), trasa jest **częściowa**: kończy się znakiem „?”, a kropkowana linia pokazuje, ile zostało do bossa. Trasa nie zna wymagań typu lina, łopata, quest czy zamknięte drzwi.
- Po zmianie bossów, pozycji albo miast w `js/data.js` przelicz trasy: `cd tools && npm i && node build-links.mjs && node build-routes.mjs` (kilkanaście minut na wszystkich rdzeniach).

## Uwagi
- W trybie lokalnym stan sprawdzeń i webhook są w `localStorage` danej przeglądarki.
- Nie publikuj URL webhooka w repozytorium (w trybie z serwerem jest sekretem Workera).
- Bossy w nawiasach są oznaczone i można je ukryć filtrem.
