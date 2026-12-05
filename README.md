# Marketscope — SaaS de market intelligence sur DataForSEO

Marketscope transforme les données de recherche Google fournies par l'API [DataForSEO](https://dataforseo.com/) en analyses de marché : taille et saisonnalité de la demande, concurrents, opportunités de mots-clés, suivi de positions.

## Fonctionnalités

| Module | Endpoints DataForSEO | Crédits |
|---|---|---|
| **Rapport de marché** : demande, valeur média, intentions, difficulté, saisonnalité, part de voix, opportunités | Labs `keyword_ideas` + `serp_competitors` | 15 |
| **Mots-clés** : volumes, tendance 12 mois, KD, CPC, intention, filtres, export CSV | Labs `keyword_ideas` | 5 |
| **Analyse de domaine** : trafic organique, valeur, positions, mouvements, top mots-clés | Labs `domain_rank_overview` + `ranked_keywords` | 5 |
| **Concurrents & keyword gap** | Labs `competitors_domain` + `domain_intersection` | 5 + 5 |
| **SERP en temps réel** (ordinateur / mobile) | SERP `google/organic/live/advanced` | 2 |
| **Backlinks** | Backlinks `summary` + `referring_domains` | 5 |
| **Tendances** (jusqu'à 5 termes) | Keywords Data `google_trends/explore` | 3 |
| **Projets & suivi de positions** : vous + 5 concurrents, historique | SERP (top 100) + Labs `keyword_overview` | 1 / mot-clé |

Côté SaaS : comptes (email + mot de passe, session JWT en cookie httpOnly), 3 plans (Starter / Pro / Agency) **payés via Stripe** avec quotas mensuels de crédits, de projets et de mots-clés suivis, journal de consommation avec le coût réel DataForSEO, historique des recherches, **cache des résultats nettoyés** (24 h par défaut : une requête déjà en cache ne coûte ni crédit ni appel API), **entrepôt BigQuery** alimenté par un **pipeline de nettoyage**.

## Flux des données

```
DataForSEO (brut)
   │  lib/dataforseo/client.ts      appel API
   ▼
Nettoyage                            lib/pipeline/  (primitives.ts, clean.ts)
   │  normalisation, bornes, aberrations, doublons, cohérence → rapport qualité
   ▼
Données propres ──► cache (ApiCache) ──► UI / suivi de positions (SQLite/Postgres)
   │
   ▼  lib/warehouse/ingest.ts       validation contre le schéma BigQuery
Outbox (WarehouseOutbox) ──► flush.ts ──► BigQuery (tables partitionnées + vues)
                     après chaque requête + cron /api/cron/warehouse
```

Rien de brut n'est enregistré : ni en cache, ni en base, ni dans l'entrepôt.

## Nettoyage des données

Chaque réponse passe par `lib/pipeline/clean.ts`, qui produit des données propres **et** un rapport de qualité (lignes reçues, conservées, rejetées par motif, corrigées par champ), visible dans **Qualité & entrepôt** et stocké dans la table `ingestions`.

| Règle | Détail |
|---|---|
| Mots-clés | Unicode NFC, minuscules, caractères invisibles et espaces multiples retirés ; rejet si vide, sans lettre/chiffre ou > 200 caractères |
| Domaines | protocole, `www`, chemin, port, point final retirés ; IDN → punycode ; format validé |
| URL | http(s) uniquement ; fragment et paramètres de tracking (`utm_*`, `gclid`, `fbclid`…) retirés |
| Nombres | chaînes converties ; bornes métier (KD 0–100, concurrence 0–1, positions 1–200, spam 0–100, rank 0–1000) ; aberrations (CPC > 1 000 $, volumes > 2 Md) → `NULL` |
| Valeurs manquantes | un volume inconnu reste `NULL` (jamais confondu avec 0) |
| Historique mensuel | mois invalides/futurs retirés, doublons fusionnés, tri chronologique |
| Dates | format DataForSEO `2021-03-15 00:00:00 +00:00` → ISO UTC ; dates hors 1998–aujourd'hui rejetées |
| Textes SERP | HTML retiré, entités décodées, longueur bornée |
| Cohérence | doublons fusionnés (on garde la ligne la plus riche), URL hors du domaine analysé rejetées, domaine exclu de ses propres concurrents, nofollow ≤ domaines référents, tranches de positions ≤ total |
| Schéma | chaque ligne est validée contre le schéma BigQuery (`lib/warehouse/schema.ts`) avant mise en file |

Les règles sont versionnées (`lib/pipeline/version.ts`) : changer la version invalide le cache et est tracé dans l'entrepôt.

## Entrepôt BigQuery

Dataset `market_intelligence` (configurable), tables partitionnées par jour de collecte et clusterisées :
`keyword_metrics`, `domain_metrics`, `domain_rankings`, `competitor_overlaps`, `keyword_gaps`, `serp_results`, `backlink_profiles`, `referring_domains`, `search_trends`, `serp_share_of_voice`, `rank_tracking`, `ingestions`
+ vues `v_keyword_latest`, `v_domain_visibility_daily`, `v_rank_history_daily`, `v_share_of_voice_latest`, `v_data_quality_daily`.

Chaque ligne porte `ingestion_id` (→ `ingestions` : compte, module, coût API, rapport qualité, version des règles). Les données de marché ne contiennent aucune donnée personnelle (l'identifiant de compte interne est le seul lien).

Mise en route :
1. Créez un compte de service avec les rôles **BigQuery Data Editor** (sur le dataset) et **BigQuery Job User** (sur le projet).
2. Renseignez `GCP_PROJECT_ID`, `BIGQUERY_LOCATION` et `GCP_SERVICE_ACCOUNT_JSON` (ou les Application Default Credentials).
3. `npm run warehouse:setup` crée dataset, tables et vues (idempotent). `npm run warehouse:sql` affiche le SQL sans rien exécuter.
4. Planifiez `GET /api/cron/warehouse` avec `Authorization: Bearer $CRON_SECRET` (déjà déclaré dans `vercel.json`, toutes les 15 min). `npm run warehouse:flush` fait la même chose en ligne de commande (`-- --retry-failed` pour relancer les lots en échec).

Fiabilité : les lignes passent par une file (outbox) en base ; l'envoi a lieu juste après la réponse HTTP puis par le cron. Les lots sont réservés avant envoi (pas de double envoi concurrent), envoyés avec un `insertId` (dédoublonnage BigQuery), et en cas d'échec partiel seules les lignes refusées restent en file (6 tentatives max). Les données de démo et les résultats servis depuis le cache ne sont pas envoyés.

## Paiements Stripe

- **Checkout** pour souscrire (`POST /api/billing/checkout`) ; si un abonnement existe déjà, le prix est changé directement avec prorata.
- **Portail client** (`POST /api/billing/portal`) : carte, factures, résiliation.
- **Webhook** `POST /api/stripe/webhook` : signature vérifiée, idempotent (table `StripeEvent`), et l'abonnement est **toujours relu auprès de Stripe** : des événements en double ou dans le désordre ne peuvent pas donner un état faux. `past_due` conserve le plan pendant les relances ; `canceled`/`unpaid`/`incomplete` repassent en Starter.

Mise en route :
1. Dans Stripe, créez deux prix récurrents mensuels (Pro 79 €, Agency 249 €) et reportez leurs `price_…` dans `STRIPE_PRICE_PRO` / `STRIPE_PRICE_AGENCY`.
2. Renseignez `STRIPE_SECRET_KEY` et `APP_URL`.
3. Créez un endpoint webhook vers `https://VOTRE_DOMAINE/api/stripe/webhook` avec les événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid`, `invoice.payment_failed`, puis copiez son secret dans `STRIPE_WEBHOOK_SECRET`.
4. Activez le portail client dans Stripe (Paramètres → Billing → Customer portal).
5. En local : `stripe login` puis `npm run stripe:listen` (affiche le `whsec_…` à utiliser).

Tant que Stripe n'est pas configuré, le changement de plan sans paiement n'est autorisé qu'en développement.

## Tests

```bash
npm test
```

31 tests (Vitest, base SQLite jetable `prisma/test.db`) : règles de nettoyage sur des données volontairement sales, validation de schéma, file d'attente BigQuery (client simulé, échec partiel et reprise), webhook Stripe (signature, idempotence, événements périmés, impayés, prix inconnu, échec et relance).

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma (SQLite en dev, PostgreSQL en prod) · Stripe · BigQuery · Recharts · Zod · Vitest.

## Démarrage

```bash
npm install
cp .env.example .env      # puis renseignez AUTH_SECRET (32+ caractères)
npx prisma db push
npm run dev
```

Ouvrez http://localhost:3000 et créez un compte.

### Mode démo vs données réelles

Sans `DATAFORSEO_LOGIN` / `DATAFORSEO_PASSWORD`, l'application tourne en **mode démo** : `src/lib/dataforseo/mock.ts` génère des réponses déterministes **au format brut de l'API**, ce qui fait passer tout le code de normalisation. Un bandeau « Données de démo » le signale dans l'interface.

Pour les vraies données, renseignez vos identifiants API (https://app.dataforseo.com/api-access) dans `.env` et redémarrez. Le solde de votre compte DataForSEO s'affiche dans *Plan & consommation*.

## Architecture

```
src/
  lib/dataforseo/
    client.ts     appel HTTP (Basic auth), erreurs, cache des résultats nettoyés, bascule démo
    raw.ts        types des réponses brutes DataForSEO
    services.ts   une fonction par fonctionnalité → données propres + rapport qualité + lots entrepôt
    mock.ts       générateur de réponses simulées
  lib/pipeline/   nettoyage (primitives.ts, clean.ts), rapport qualité, version des règles
  lib/warehouse/  schéma BigQuery, ingestion (outbox), envoi (flush), configuration
  lib/billing/    Stripe (client, synchronisation d'abonnement, webhook)
  lib/            auth, quotas (usage.ts, plans.ts), marchés, formatage
  app/api/        auth, research/[feature], projects, billing, stripe/webhook, cron/warehouse
scripts/          warehouse-setup.ts, warehouse-flush.ts
tests/            Vitest
  app/app/        tableau de bord (pages protégées)
  components/     UI, graphiques, vues client
prisma/schema.prisma
```

Ajouter un module = une fonction de nettoyage dans `pipeline/clean.ts` + une fonction dans `services.ts` (avec ses lots d'entrepôt) + une table dans `warehouse/schema.ts` + une entrée dans `handlers` (`app/api/research/[feature]/route.ts`) + un coût dans `plans.ts` + une vue.

## Pour la production

- **Base de données** : passez `provider = "postgresql"` dans `prisma/schema.prisma` et pointez `DATABASE_URL` vers votre instance.
- **Suivi de positions automatique** : appelez `POST /api/projects/:id/check` depuis un cron. Pour de gros volumes, préférez les endpoints SERP `task_post` / `tasks_ready`, ~3× moins chers que `live`.
- **Purge** : les tables `ApiCache`, `WarehouseOutbox` (statut `done`) et `IngestionLog` grossissent ; prévoyez une purge périodique. Côté BigQuery, `BIGQUERY_PARTITION_EXPIRATION_DAYS` règle la rétention.
- **Marchés** : la liste est dans `src/lib/locations.ts` (codes de localisation DataForSEO).
