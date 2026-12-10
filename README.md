# Tibia Nemesis Tracker

Lista bossów nemesis w Tibii z podziałem na miasta. Przy każdym bossie klikasz **Sprawdzone** – boss dostaje 3-godzinny licznik, a po jego upływie wraca na listę „do sprawdzenia”. Przy każdym sprawdzeniu aplikacja może wysłać wiadomość na kanał Discorda przez webhook.

## Uruchomienie lokalnie
Otwórz `index.html` w przeglądarce. Nie ma żadnych zależności.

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

## Discord
1. Kanał na serwerze → **Ustawienia kanału → Integracje → Webhooki → Nowy webhook → Kopiuj URL**.
2. W aplikacji kliknij **Discord / nick**, wklej URL i wpisz nick.
3. Kliknięcie **Sprawdzone** wyśle na kanał: „✅ Nick sprawdził Boss (Miasto)”.

## Interaktywna mapa
- Kliknij bossa na liście, a mapa przeleci do jego pozycji i przełączy odpowiednie piętro (0 = parter, − = podziemia).
- Piny są amber (do sprawdzenia) lub zielone (sprawdzone). Kliknij pin, aby wybrać bossa.
- **Zaplanuj trasę** układa kolejność bossów do sprawdzenia (najbliższy sąsiad) i rysuje ją na mapie.
- Dla bossów bez współrzędnych użyj **Ustaw pozycję na mapie**. Własne pozycje zapisują się w przeglądarce, a **Kopiuj moje pozycje** (w ustawieniach) eksportuje je do JSON.
- Mapy pięter i współrzędne pochodzą z projektu [tibia-map-data](https://github.com/tibiamaps/tibia-map-data) (TibiaMaps). Dane są w `map/` i w obiekcie `POS` w `index.html`.

## Automatyczna trasa
- Wybierz **Start** (miasto albo własny punkt kliknięty na mapie). Po wybraniu bossa różowa linia pokaże drogę ze startu do niego, razem ze zmianami pięter (strzałki ↑ ↓).
- Algorytm A* liczy się w przeglądarce na mapach przejścia z [tibia-map-data](https://github.com/tibiamaps/tibia-map-data) (`map/walk-XX.png`) i na połączeniach schodów między piętrami (`map/links.json`).
- Dane o przejściach między piętrami są niepełne (dziury, liny, teleporty, questy), więc do głębokich bossów trasa bywa **częściowa** i kończy się tam, gdzie dane się urywają. Nie uwzględnia też wymagań typu lina, łopata czy quest.
- Pierwsze liczenie wczytuje mapy przejścia, a kolejne są szybsze. Strona musi działać przez GitHub Pages lub lokalny serwer (`python3 -m http.server`), nie przez plik `file://`.

## Uwagi
- Stan sprawdzeń i webhook są w `localStorage` danej przeglądarki. Wspólnym dziennikiem dla całej ekipy jest kanał Discorda.
- Nie publikuj URL webhooka w repozytorium.
- Bossy w nawiasach są oznaczone i można je ukryć filtrem.
