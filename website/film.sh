#!/usr/bin/env bash
# Puts the film on the page: website/film.sh PATH/sp9ak-reklama-16x9.mp4  (rendered by marketing/reklama.mjs).
# The result is not kept in git.
set -euo pipefail
src="${1:?użycie: film.sh PLIK.mp4}"
out="$(dirname "$0")/public/film"
mkdir -p "$out"
ffmpeg -v error -y -i "$src" -vf scale=1280:-2 -c:v libx264 -preset slow -crf 27 -pix_fmt yuv420p -c:a aac -b:a 112k -movflags +faststart "$out/sp9ak.mp4"
ffmpeg -v error -y -ss 1.8 -i "$src" -vf scale=1280:-2 -frames:v 1 -quality 85 "$out/poster.webp"
