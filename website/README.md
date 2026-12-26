# Strona o sp9ak

Jednostronicowy landing page w [Astro](https://astro.build). Korzysta z czcionek, znaku i kodu stylów tekstu
z aplikacji, więc buduje się tylko wewnątrz tego repozytorium. Aplikacja nie zależy od strony.

```bash
cd website
npm install
npm run dev                        # podgląd w trakcie pracy
npm run build                      # wynik w dist/
node shots.mjs                     # od nowa zrzuty aplikacji w trzech motywach (po zmianie wyglądu)
./film.sh <ścieżka>/sp9ak-reklama-16x9.mp4   # osadza film; bez niego sekcja pokazuje opis
```

Teksty o funkcjach są w `src/pages/index.astro` i nie aktualizują się same.
