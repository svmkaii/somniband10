#!/bin/bash
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
FILE="${1:-}"
if [ -z "$FILE" ]; then
  printf 'Glisse ici le fichier SomniBand-etats-Xiaomi.json puis Entrée : '
  read -r FILE
fi
FILE="${FILE#\"}"; FILE="${FILE%\"}"
if [ ! -f "$FILE" ]; then
  echo 'Fichier introuvable, exporte le journal .json depuis l’iPhone.'
else
  python3 "$ROOT/tools/analyser_sommeil_live.py" "$FILE"
fi
printf '\nEntrée pour fermer. '; read -r _
