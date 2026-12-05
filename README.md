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

Côté SaaS : comptes (email + mot de passe, session JWT en cookie httpOnly), 3 plans (Starter / Pro / Agency) avec quotas mensuels de crédits, de projets et de mots-clés suivis, journal de consommation avec le coût réel DataForSEO, historique des recherches, **cache des réponses API en base** (24 h par défaut : une requête déjà en cache ne coûte ni crédit ni appel API).

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma (SQLite en dev, PostgreSQL en prod) · Recharts · Zod.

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
    client.ts     appel HTTP (Basic auth), gestion des erreurs, cache en base, bascule démo
    raw.ts        types des réponses brutes DataForSEO
    services.ts   une fonction par fonctionnalité → données normalisées (types.ts)
    mock.ts       générateur de réponses simulées
  lib/            auth, quotas (usage.ts, plans.ts), marchés, formatage
  app/api/        auth, research/[feature], projects, billing
  app/app/        tableau de bord (pages protégées)
  components/     UI, graphiques, vues client
prisma/schema.prisma
```

Ajouter un module = une fonction dans `services.ts` + une entrée dans `handlers` (`app/api/research/[feature]/route.ts`) + un coût dans `plans.ts` + une vue.

## Pour la production

- **Base de données** : passez `provider = "postgresql"` dans `prisma/schema.prisma` et pointez `DATABASE_URL` vers votre instance.
- **Paiement** : `POST /api/billing` change le plan directement (démo). Remplacez-le par une session Stripe Checkout et mettez `plan` à jour depuis le webhook.
- **Suivi de positions automatique** : appelez `POST /api/projects/:id/check` depuis un cron (ou portez la logique dans un job). Pour de gros volumes, préférez les endpoints SERP en mode `task_post` / `tasks_ready`, ~3× moins chers que `live`.
- **Marchés** : la liste est dans `src/lib/locations.ts` (codes de localisation DataForSEO).
