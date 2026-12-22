#!/bin/bash
# SomniBand iOS companion setup -- cannot change or pair your watch.
set -u
ROOT="$(cd "$(dirname "$0")" && pwd)"
WORK="$ROOT/espace-de-travail"
REPO="$WORK/freeband"
PATCH="$ROOT/freeband-extension/installer_diagnostic.py"

fail() { printf '\nERREUR : %s\n' "$1"; printf '\nAppuie sur Entrée pour fermer. '; read -r _; exit 1; }

printf '\n=====================================================\n  SomniBand — Préparer le diagnostic natif iPhone\n=====================================================\n'
[ "$(uname -s)" = "Darwin" ] || fail 'Ce lanceur est prévu pour un Mac avec Xcode.'
command -v git >/dev/null || fail 'Git absent : lance xcode-select --install dans Terminal.'
command -v python3 >/dev/null || fail 'Python 3 absent. Installe les outils de ligne de commande Xcode.'
[ -d /Applications/Xcode.app ] || fail 'Installe Xcode depuis le Mac App Store, puis relance ce fichier.'
mkdir -p "$WORK"
if [ -d "$REPO" ]; then
  [ -d "$REPO/.git" ] || fail 'Le dossier freeband existe sans dépôt Git : aucune modification effectuée.'
  echo 'Freeband déjà téléchargé : le dépôt ne sera ni mis à jour ni écrasé.'
else
  echo 'Téléchargement du code source Freeband (aucun accès au bracelet)...'
  git clone --depth 1 https://github.com/cobanov/freeband.git "$REPO" || fail 'Téléchargement Git impossible.'
fi

if grep -q 'SomniBand native monitor v0.6' "$REPO/ios/Freeband/Band/BandLink.swift" 2>/dev/null; then
  echo 'Extension SomniBand déjà présente : aucune double installation.'
else
  echo 'Vérification de la compatibilité du code...'
  python3 "$PATCH" "$REPO" --check || fail 'Cette version de Freeband a changé : aucun patch appliqué.'
  echo 'Ajout réversible de SomniBand aux sources iOS...'
  python3 "$PATCH" "$REPO" || fail 'Patch refusé : consulter le journal ci-dessus.'
fi

if ! command -v xcodegen >/dev/null; then
  echo ''
  echo 'XcodeGen est nécessaire pour préparer Freeband.xcodeproj.'
  if command -v brew >/dev/null; then
    printf 'Installer XcodeGen avec Homebrew maintenant ? [o/N] '
    read -r yn
    case "$yn" in o|O|oui|OUI|y|Y|yes|YES) brew install xcodegen || fail 'Installation XcodeGen échouée.';; *) fail 'Lance brew install xcodegen puis relance ce fichier.';; esac
  else
    fail 'Installe Homebrew puis xcodegen (brew install xcodegen) et relance le script.'
  fi
fi

# This is the author's cloned Freeband, not your watch or the Mi Fitness app.
# Avoid Xcode accidentally signing using Freeband author's certificate.
PROJECT="$REPO/ios/project.yml"
if [ -f "$PROJECT" ]; then
  python3 - "$PROJECT" <<'PYPROJECT'
import pathlib,sys,re,getpass
p=pathlib.Path(sys.argv[1]); t=p.read_text(); original=t
# Change default upstream example settings ONLY, preserve your own previous settings.
t=t.replace('DEVELOPMENT_TEAM: 6U58AKY6F8', 'DEVELOPMENT_TEAM: ""')
if 'PRODUCT_BUNDLE_IDENTIFIER: dev.cobanov.freeband' in t:
    owner=re.sub(r'[^a-z0-9]+','',getpass.getuser().lower())[:20] or 'local'
    t=t.replace('PRODUCT_BUNDLE_IDENTIFIER: dev.cobanov.freeband',
                f'PRODUCT_BUNDLE_IDENTIFIER: com.somniband.companion.{owner}')
if t!=original:
    backup=p.with_suffix(p.suffix+'.somniband-original')
    if not backup.exists(): backup.write_text(original)
    p.write_text(t)
print('Signature Apple : sélectionner VOTRE équipe dans Xcode > Signing & Capabilities.')
PYPROJECT
fi

cd "$REPO/ios" || fail 'Dossier iOS Freeband introuvable.'
xcodegen generate || fail 'La génération Xcode du projet Freeband a échoué.'
echo ''
echo 'Projet généré. Aucune modification de la montre, aucun appairage.'
echo 'Dans Xcode : choisis ton Apple ID / Team, ton iPhone connecté, puis Run (▶).'
echo 'Dans Freeband : Band > SomniBand · sommeil natif > Démarrer le suivi.'
open Freeband.xcodeproj || true
printf '\nAppuie sur Entrée pour fermer. '; read -r _
