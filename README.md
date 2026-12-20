# Objectifs — fond d'écran vivant

**Ouvrir l'app :** `Ctrl + Alt + O` (ou l'icône *Objectifs* sur le Bureau / dans le menu Démarrer).
Le fond d'écran se met à jour tout seul à chaque modification et chaque jour à minuit.

## Routine
- **Début de mois** → *Ce mois* : objectif en €, grosses tâches.
- **La veille au soir** → *Aujourd'hui* : section *Demain*, ou « + Demain » sur une grosse tâche pour la découper.
- **Le matin** → *Aujourd'hui* : écris ton **objectif du jour**, puis coche au fil de la journée.
- **Fin de mois** → *Ce mois* : montant encaissé, bilan, puis *Clôturer* (choix des tâches à reporter).
- **Historique** → graphique encaissé/objectif, mois par mois, tâches laissées en suspens.

Raccourcis dans l'app : `N` nouvelle tâche · `←` `→` changer de jour · `Ctrl+1…6` sections (Aujourd'hui, Ce mois, Cette année, Historique, Objectif, Sauvegarde).

## Données
- Base de données SQLite locale : `data/objectifs.db`
- Sauvegarde automatique quotidienne : `data/backups/` (60 jours gardés)
- Export JSON : bouton *Exporter* (Historique ou Réglages)

## Sauvegarde en ligne (section *Sauvegarde* de l'app)
- **OneDrive** (automatique) : `OneDrive\Objectifs - sauvegardes\` — la base complète, mise à jour 1 min après chaque modification,
  plus `Hebdo\` avec une copie et un récap lisible chaque dimanche soir.
- **Telegram** : récap chaque dimanche à 20 h + la base en pièce jointe une fois par mois. À connecter une fois via @BotFather (étapes dans l'app).

## Bot Telegram (@mes_objectifs_bot)
`/jour` `/demain` `/mois` `/annee` `/argent` `/rappel` — ou écris simplement un message pour ajouter une tâche.
Rappel chaque soir (bilan + « prépare demain »), bilans de fin de mois et d'année, message d'anniversaire.
Il tourne sur le PC, ou chez Cloudflare pour marcher PC éteint : voir **[CLOUDFLARE.md](CLOUDFLARE.md)**.
- **Restaurer sur un nouveau PC** : réinstaller l'app, l'arrêter, copier `objectifs-derniere-version.db` dans `data\` en le renommant `objectifs.db`, relancer.

## Fichiers
- `app/index.html` : l'app · `wallpaper/template.html` : le design du fond d'écran · `server.js` : moteur + base
- `bot/core.mjs` : le bot (le même code sur le PC et chez Cloudflare) · `cloudflare/worker.mjs` + `wrangler.jsonc` : la version Cloudflare · `cfsync.js` : synchro PC ↔ Cloudflare
- `uninstall.ps1` : retire tout et remet l'ancien fond d'écran (garde tes données)
