#!/usr/bin/env bash
# Buduje stronę projektu (website/) do katalogu website/dist/.
# Użycie: scripts/build.sh [FILM.mp4]
#   FILM.mp4 to źródłowy film na stronę; potrzebny za pierwszym razem i po jego zmianie.
set -euo pipefail

SITE="$(cd "$(dirname "$0")/.." && pwd)/website"

if [ $# -gt 0 ]; then
    "$SITE/film.sh" "$(realpath "$1")"
fi
if [ ! -f "$SITE/public/film/sp9ak.mp4" ]; then
    echo "Brak filmu na stronę. Uruchom: scripts/build.sh ŚCIEŻKA/DO/FILMU.mp4" >&2
    exit 1
fi

cd "$SITE"
npm ci
npm run build
echo "Gotowe: $SITE/dist/"
