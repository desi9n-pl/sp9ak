# Film i materiały o sp9ak

Film powstaje z prawdziwej aplikacji z tego repozytorium: klawisze są prawdziwe, mowa symulowana,
okna innych programów to ilustracje. Wymaga `npm install`, Chrome, `ffmpeg` i Pythona.

```bash
node marketing/reklama.mjs          # 81 s, 60 kl./s, 16:9 i 9:16; wynik w katalogu wypisanym na początku
node marketing/reklama.mjs 16x9     # tylko jeden format; OUT=<katalog> wybiera miejsce
node marketing/nagraj.mjs           # krótkie zajawki (klatki) i zrzuty ekranu
```

Film nie aktualizuje się sam: po zmianie w aplikacji trzeba go wyrenderować i obejrzeć. Nowa funkcja
wymaga nowej sceny, a zmiana identyfikatora przycisku poprawki selektora. Przy renderze powstaje lista scen
`sceny-<format>.md`. Sceny są w `reklama.mjs` (komentarze `// ── … ──`), grafika w `scena.html`,
muzyka (własna, syntetyczna) w `muzyka.py`. Gotowych filmów nie trzymamy w repozytorium.

Licencja MIT nie obejmuje znaku desi9n.pl (`desi9n-logo.svg`).
