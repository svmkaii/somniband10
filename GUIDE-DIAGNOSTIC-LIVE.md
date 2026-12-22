# Guide rapide — SomniBand 10 v0.7

Le **suivi natif expérimental est dans l'extension iPhone Freeband** (`freeband-extension/`), **pas dans l'application Vela lancée dans l'émulateur Windows**. Le `watch/` reste un prototype non autonome.

1. Depuis le Mac, cloner Freeband et exécuter `python3 freeband-extension/installer_diagnostic.py /chemin/vers/freeband --check`, puis sans `--check`.
2. Avec XcodeGen et Xcode, générer Freeband et le lancer sur ton iPhone.
3. Fermer Mi Fitness temporairement, sans dissocier ou réinitialiser, puis connecter Freeband selon son guide.
4. `Band → SomniBand · sommeil natif → Démarrer le suivi natif`.
5. Vérifier dans le journal les messages `2/78`, `2/79`, leur heure et le statut du bracelet porté.
6. Configurer seuil, motif, répétitions. L'alerte via commande Find band reste **expérimentale et non fiable pour dormir la nuit**.
7. Pour annuler : `python3 freeband-extension/installer_diagnostic.py /chemin/vers/freeband --revert`, puis rouvrir Mi Fitness.

Lis **README.md** pour les commandes exactes, les limitations d'iOS et les tests.
