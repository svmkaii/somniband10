# SomniBand 10 v0.7

Prototype pour observer sur iPhone les états de sommeil que peut transmettre une Xiaomi Smart Band 10 et expérimenter des rappels par vibration.

## Fonctionnement

Une extension iOS de Freeband interroge le bracelet en Bluetooth. Le compteur additionne les périodes confirmées où le bracelet est porté et indique le sommeil. Les états inconnus, les réveils et les interruptions prolongées suspendent le cumul. Le diagnostic peut exporter un journal JSON.

Le studio `desktop/index.html` permet d’essayer le comportement hors ligne. Le dossier `watch/` contient l’interface expérimentale Xiaomi Vela. Le suivi en direct passe par Freeband sur iPhone.

## Tester

Pour le studio, ouvrir `desktop/index.html`. Sur Mac, lire [COMMENCER-ICI.txt](COMMENCER-ICI.txt), puis suivre l’installation Freeband et la signature normale via Xcode. Le [guide de diagnostic](GUIDE-DIAGNOSTIC-LIVE.md) détaille les essais. L’installation cible la copie locale de Freeband. Elle laisse le firmware du bracelet intact.

La disponibilité des états sur le bracelet standard, les vibrations et la tenue d’une session en arrière-plan restent à confirmer sur matériel. Garder une alarme classique pour les réveils importants.
