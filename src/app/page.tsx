import Link from "next/link";
import { getSessionUserId } from "@/lib/auth";
import { PLANS, type PlanId } from "@/lib/plans";
import { Logo } from "@/components/shell";

const FEATURES = [
  { t: "Rapport de marché", d: "Taille de la demande, valeur média, saisonnalité, intentions et part de voix des acteurs dans Google, sur 200 mots-clés en une requête." },
  { t: "Concurrents & keyword gap", d: "Détectez vos vrais concurrents organiques et les mots-clés qu'ils captent sans vous." },
  { t: "Recherche de mots-clés", d: "Volumes, tendance 12 mois, difficulté, CPC et intention pour des centaines d'idées." },
  { t: "Analyse de domaine", d: "Trafic organique estimé, valeur du trafic, répartition des positions et pages qui performent." },
  { t: "SERP en temps réel", d: "Top 20 live, fonctionnalités SERP (extraits, PAA, vidéos…) sur ordinateur ou mobile." },
  { t: "Suivi de positions", d: "Suivez vos positions et celles de 5 concurrents par projet, avec historique." },
  { t: "Backlinks", d: "Autorité, domaines référents, score de spam et typologie des liens." },
  { t: "Tendances", d: "Comparez l'intérêt pour 5 termes dans Google Trends, de 30 jours à 5 ans." },
];

export default async function Landing() {
  const loggedIn = !!(await getSessionUserId());
  return (
    <div className="bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-5 text-sm">
          <a href="#fonctionnalites" className="hidden text-ink-2 hover:text-ink sm:inline">Fonctionnalités</a>
          <a href="#tarifs" className="hidden text-ink-2 hover:text-ink sm:inline">Tarifs</a>
          {loggedIn ? (
            <Link href="/app" className="rounded-lg bg-brand px-3.5 py-2 font-medium text-white hover:bg-brand-dark">Ouvrir l'app</Link>
          ) : (
            <>
              <Link href="/login" className="text-ink-2 hover:text-ink">Connexion</Link>
              <Link href="/signup" className="rounded-lg bg-brand px-3.5 py-2 font-medium text-white hover:bg-brand-dark">Essai gratuit</Link>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-6 pt-16 pb-20">
        <p className="text-sm font-medium text-brand">Market intelligence · données DataForSEO</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Comprenez votre marché à partir de ce que vos clients cherchent vraiment.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-ink-2">
          Marketscope transforme les données de recherche Google en décisions : taille et saisonnalité de la demande, concurrents qui captent l'attention, opportunités à saisir.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={loggedIn ? "/app/market" : "/signup"} className="rounded-lg bg-brand px-5 py-3 text-sm font-medium text-white hover:bg-brand-dark">Générer un rapport de marché</Link>
          <a href="#fonctionnalites" className="rounded-lg border border-line px-5 py-3 text-sm font-medium hover:bg-plane">Découvrir les fonctionnalités</a>
        </div>
        <dl className="mt-14 grid max-w-3xl grid-cols-2 gap-6 border-t border-line pt-8 sm:grid-cols-4">
          {[["12", "marchés"], ["8", "modules d'analyse"], ["24 h", "de cache partagé"], ["0 €", "pour commencer"]].map(([v, l]) => (
            <div key={l}><dt className="text-2xl font-semibold">{v}</dt><dd className="text-sm text-ink-2">{l}</dd></div>
          ))}
        </dl>
      </section>

      <section id="fonctionnalites" className="border-t border-line bg-plane py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Tout pour lire un marché, au même endroit</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.t} className="rounded-xl border border-line bg-white p-5">
                <h3 className="text-sm font-semibold">{f.t}</h3>
                <p className="mt-2 text-sm text-ink-2">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="tarifs" className="py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Tarifs simples, à l'usage</h2>
          <p className="mt-2 text-ink-2">Chaque analyse consomme des crédits. Les résultats déjà en cache sont gratuits.</p>
          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            {(Object.keys(PLANS) as PlanId[]).map((id) => {
              const p = PLANS[id];
              return (
                <div key={id} className={"rounded-xl border p-6 " + (id === "pro" ? "border-brand ring-2 ring-brand/15" : "border-line")}>
                  <div className="font-semibold">{p.name}</div>
                  <div className="mt-2"><span className="text-3xl font-semibold">{p.price} €</span><span className="text-sm text-ink-2"> / mois</span></div>
                  <ul className="mt-5 space-y-2 text-sm text-ink-2">
                    <li>{p.credits.toLocaleString("fr-FR")} crédits / mois</li>
                    <li>{p.projects} projet(s) · {p.trackedKeywords.toLocaleString("fr-FR")} mots-clés suivis</li>
                    {p.features.map((f) => <li key={f}>{f}</li>)}
                  </ul>
                  <Link href="/signup" className={"mt-6 block rounded-lg px-4 py-2.5 text-center text-sm font-medium " + (id === "pro" ? "bg-brand text-white hover:bg-brand-dark" : "border border-line hover:bg-plane")}>Commencer</Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <footer className="border-t border-line py-8 text-center text-xs text-ink-2">
        © {new Date().getFullYear()} Marketscope · Données de recherche fournies par l'API DataForSEO
      </footer>
    </div>
  );
}
