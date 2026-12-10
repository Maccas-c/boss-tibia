/* Ustawienia strony.
   api: adres serwera (server/, Cloudflare Worker), np. "https://nemesis-tracker-api.twoj-login.workers.dev".
        Puste = tryb lokalny: sprawdzenia tylko w tej przeglądarce, webhook Discorda wpisuje każdy sam.
        Ustawione = logowanie przez Discorda, wpuszcza tylko rangę z serwera, wspólna lista sprawdzeń dla całej ekipy.
   roleName: nazwa rangi pokazywana na ekranie logowania (samo sprawdzanie rangi robi serwer). */
'use strict';
const CONFIG = {
  api: '',
  roleName: 'Hunter',
  pollSeconds: 20,
};
