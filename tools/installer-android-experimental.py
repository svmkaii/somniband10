#!/usr/bin/env python3
"""Lanceur facultatif de l'outil tiers xiaomi-band-development.
N'effectue aucun flash firmware; nécessite téléphone Android ADB et consentement explicite.
NE FONCTIONNE PAS AVEC IPHONE. Aucun code du dépôt externe n'est inclus.
"""
from pathlib import Path
import argparse
import shutil
import subprocess
import sys
p=argparse.ArgumentParser(description='SomniBand: installation Vela via Android + outil tiers')
p.add_argument('--community-tool', required=True,help='Chemin local vers xiaomi-band-development (dépôt externe, à examiner)')
p.add_argument('--dry-run',action='store_true',help='Vérifier les prérequis sans installer')
a=p.parse_args()
root=Path(__file__).resolve().parents[1]
tool=Path(a.community_tool).expanduser().resolve()
script=tool/'scripts'/'deploy.sh'
if not script.is_file(): sys.exit('Refus : scripts/deploy.sh introuvable dans le dépôt choisi.')
if not shutil.which('adb'): sys.exit('Refus : adb requis et introuvable.')
if not (root/'watch'/'src'/'manifest.json').is_file(): sys.exit('Refus : projet source introuvable.')
connection=subprocess.run(['adb','devices'],capture_output=True,text=True,check=False)
connected=[line for line in connection.stdout.splitlines()[1:] if line.strip().endswith('\tdevice')]
print(connection.stdout)
if len(connected)!=1: sys.exit('Refus : il faut exactement un téléphone Android autorisé connecté par ADB.')
if a.dry_run: print('Prérequis OK. AUCUN transfert exécuté.');sys.exit(0)
print('ATTENTION: méthode tierce expérimentale ; appairage iPhone possiblement perturbé.')
print('Le script tiers peut ouvrir un écran caché de Mi Fitness sur Android.')
print('Ne pas utiliser en cas de doute. Ne pas flasher firmware, bootloader ou partition.')
answer=input('Taper exactement INSTALLER SOMNIBAND pour continuer : ')
if answer != 'INSTALLER SOMNIBAND': sys.exit('Annulé sans modification.')
subprocess.run(['bash',str(script),'--project',str(root/'watch')],check=True,cwd=str(tool))
