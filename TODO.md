# To-do du projet Objectifs

Ordre prévu : **1. Anniversaire → 2. Bot Telegram → 3. Préparer le projet pour Cloudflare → 4. GitHub (tu me donnes le lien, je pousse) → 5. Tu déploies sur Cloudflare.**

## Fait
- [x] Nouveau fond d'écran en production (cartes Année / Mois / Aujourd'hui, calendrier à points 2027 – 2028, graphe de l'argent avec avance / retard)
- [x] App : vue « Cette année » (montant, objectifs, grosses tâches) + objectifs du mois
- [x] Icône 1M « lingot d'or » (fond doré, 1M noir) sur les raccourcis, dans l'app et son onglet
- [x] Démarrage automatique du serveur à l'ouverture de session Windows (aucune action à faire)
- [x] Sauvegarde complète sur Telegram une fois par mois (récap chaque dimanche)

## 1. Anniversaire (1er février, réglable dans l'app)
- [x] Fond d'écran : pluie de confettis + message « Joyeux anniversaire » à la place de « Get to work. » ce jour-là
- [x] Calendrier : point d'anniversaire en rose
- [x] App : à l'ouverture le jour J, écran d'accueil avec confettis animés
- [x] Bot : message d'anniversaire le matin (avec le bilan « depuis ton dernier anniversaire » : jours tenus, argent encaissé)

## 2. Bot Telegram (@mes_objectifs_bot) — fait, tourne sur le PC (bot/core.mjs) en attendant Cloudflare
Tout passe par le bot, et chaque action est reprise dans l'app et sur le fond d'écran.
- [x] Commandes : `/jour` (tâches du jour avec boutons à cocher), `/demain` (voir / ajouter les tâches de demain), `/mois`, `/annee`, `/argent` (encaissé + avance / retard)
- [x] Ajouter une tâche en écrivant simplement un message (le bot demande : aujourd'hui ou demain ?)
- [x] Cocher une tâche dans la journée avec un bouton ✓
- [x] Rappel du soir (entre 20 h et 23 h, heure réglable) : bilan de la journée (cocher ce qui est fait, reporter le reste) puis « prépare demain »
- [x] Fin de mois : rappel pour le bilan (montant encaissé, objectifs, grosses tâches, reports) puis plan du mois suivant (objectifs, grosses tâches, montant)
- [x] Fin d'année : même chose pour l'année
- [x] Anniversaire : message spécial (voir plus haut)
- [x] Sécurité : le bot ne répond qu'à ton compte Telegram
- [x] Photo du bot : posée automatiquement par l'app (Bot API `setMyProfilePhoto`, `app/icone/avatar-telegram.jpg`)

## 3. Préparer le projet pour Cloudflare (PC éteint = le bot marche quand même)
- [x] Worker Cloudflare qui fait tourner le bot (webhook Telegram + rappels programmés)
- [x] Stockage côté Cloudflare (Durable Object gratuit, créé tout seul), synchronisé avec ta base locale : le PC envoie ses changements au Worker et récupère ce que tu as fait via Telegram
- [x] Clé secrète partagée entre ton PC et le Worker (jamais dans GitHub)
- [x] `wrangler.jsonc` + guide pas à pas : [CLOUDFLARE.md](CLOUDFLARE.md)
- [x] `.gitignore` : ne jamais pousser `data/` (ta base), `out/`, le jeton Telegram

## 4. GitHub
- [x] Projet poussé sur github.com/ridwaneladany-dotcom/Fond-d-cran-obj (sans tes données ni secrets)
- [x] Déployé sur Cloudflare et connecté : le bot tourne chez Cloudflare, synchro PC ↔ Telegram vérifiée
- [x] Épingle de la barre des tâches : les raccourcis portent l'identifiant de la fenêtre (`MSEdge.localhost_/`), donc icône 1M et nom Objectifs

## 5. Finitions (décembre 2026)
- [x] Champ « Objectif du jour » retiré (app, bot, récap, base)
- [x] Sécurité : contrôle de l'hôte (anti DNS rebinding), en-têtes de sécurité, journal tournant, le serveur ne plante plus sur une erreur imprévue
- [x] Fond d'écran : un fond par jour de la semaine (lundi Incandescence → dimanche Aube), fond Fête le jour de l'anniversaire
- [x] Cartes du fond d'écran en verre liquide (lentille sur les bords, reflets 3D, teinte adaptative)
- [x] App en verre liquide sur la vague du jour (lumière qui suit la souris), écran d'ouverture assorti
