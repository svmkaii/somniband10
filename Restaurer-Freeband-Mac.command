#!/bin/bash
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
REPO="$ROOT/espace-de-travail/freeband"
PATCH="$ROOT/freeband-extension/installer_diagnostic.py"
fail() { echo "ERREUR : $1"; printf 'Entrée pour fermer. '; read -r _; exit 1; }
[ -d "$REPO/.git" ] || fail 'Le dépôt Freeband local n’existe pas.'
python3 "$PATCH" "$REPO" --revert || fail 'Impossible de restaurer automatiquement les sources Freeband.'
PROJECT="$REPO/ios/project.yml"
if [ -f "$PROJECT.somniband-original" ]; then
  cp "$PROJECT.somniband-original" "$PROJECT" && rm "$PROJECT.somniband-original"
fi
if command -v xcodegen >/dev/null; then (cd "$REPO/ios" && xcodegen generate) || true; fi
echo 'Sources Freeband restaurées. Aucune réinitialisation de ta Band 10 nécessaire.'
echo 'Tu peux supprimer l’application Freeband modifiée de ton iPhone et rouvrir Mi Fitness.'
printf 'Entrée pour fermer. '; read -r _
