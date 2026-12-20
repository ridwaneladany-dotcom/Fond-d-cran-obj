# Mettre le bot sur Cloudflare (pour qu'il marche PC éteint)

Durée : 10 minutes environ. C'est gratuit (offre Workers Free).
Tu n'as **rien à installer** : tout se fait dans le site de Cloudflare et dans l'app Objectifs.

## Ce qui part chez Cloudflare
- Le **code du bot** : dossier `cloudflare/` et `bot/core.mjs`, envoyés depuis GitHub.
- Une **copie de tes tâches, objectifs et montants**, pour que le bot puisse te répondre. Elle est rangée dans ton compte Cloudflare, dans un « Durable Object » créé automatiquement.

Ce qui **ne part jamais** sur GitHub : ta base (`data/`), le fond d'écran (`out/`), ton jeton Telegram et la clé de synchro (voir `.gitignore`).

## 1. Créer le Worker depuis GitHub
1. Connecte-toi sur **dash.cloudflare.com**.
2. Menu **Workers & Pages** → **Create** → **Import a repository** (ou *Connect to Git*).
3. Autorise Cloudflare sur ton GitHub, puis choisis le dépôt **Fond-d-cran-obj**.
4. Réglages du projet :
   - **Project name** : `objectifs-bot`. Il doit être identique au `name` de `wrangler.jsonc`, sinon le déploiement échoue.
   - **Build command** : laisse vide.
   - **Deploy command** : `npx wrangler deploy` (valeur par défaut).
   - **Root directory** : laisse vide (racine du dépôt).
5. Clique **Deploy**. Au bout d'une minute, tu obtiens une adresse du type
   `https://objectifs-bot.<ton-nom>.workers.dev`. Si tu l'ouvres, elle affiche « Objectifs : le bot tourne. ».

## 2. Ajouter les deux secrets
Dans le Worker **objectifs-bot** → **Settings** → **Variables and Secrets** → **Add** : choisis le type **Secret** pour chacun.

| Nom | Valeur |
| --- | --- |
| `BOT_TOKEN` | Le jeton de @mes_objectifs_bot. Si tu ne l'as plus, envoie `/token` à @BotFather. |
| `SYNC_SECRET` | La clé de synchro créée par l'app : *Sauvegarde* → *Cloudflare* → **Créer la clé** → **Copier**. |

Clique **Deploy** pour enregistrer.

## 3. Brancher l'app
Dans l'app : **Sauvegarde** → **Cloudflare** → colle l'adresse du Worker → **Connecter**.

L'app vérifie que tout répond, envoie tes données, puis branche Telegram sur Cloudflare. Ensuite :
- Ce que tu fais dans l'app part chez Cloudflare en 2 secondes.
- Ce que tu fais sur Telegram arrive dans l'app et sur le fond d'écran en 20 secondes environ, quand le PC est allumé.
- PC éteint : le bot continue de répondre et d'envoyer tes rappels. Tout se rattrape au prochain démarrage.

Pour revenir en arrière : **Repasser le bot sur ce PC**, dans la même section.

## Mises à jour
Chaque fois que je pousse une modification sur GitHub, Cloudflare redéploie le bot tout seul. Tu n'as rien à faire.

## En cas de souci
- **« Clé de synchro refusée »** : le secret `SYNC_SECRET` n'est pas exactement la clé affichée dans l'app. Recopie-la, puis **Deploy**.
- **« le jeton du bot ne marche pas »** : vérifie le secret `BOT_TOKEN`.
- **Le bot ne répond plus** : regarde **Workers & Pages** → **objectifs-bot** → **Logs**.
