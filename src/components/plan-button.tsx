"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorBox } from "./ui";

async function post(url: string, body?: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? `Erreur ${res.status}`);
  return j;
}

/**
 * - Stripe configuré : plan payant → Checkout (ou changement de prix si déjà abonné) ;
 *   retour au plan gratuit → portail client (résiliation).
 * - Stripe non configuré (dev) : changement direct pour tester les quotas.
 */
export function PlanButton({ plan, current, stripe, subscribed, disabled }: { plan: string; current: boolean; stripe: boolean; subscribed: boolean; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (current) return <Button variant="secondary" disabled className="w-full">Plan actuel</Button>;
  if (disabled) return <Button variant="secondary" disabled className="w-full">Bientôt disponible</Button>;

  const label = plan === "free" ? (subscribed ? "Résilier via le portail" : "Passer en Starter") : subscribed ? "Changer de plan" : "S'abonner";

  return (
    <div>
      <Button
        className="w-full"
        variant={plan === "free" ? "secondary" : "primary"}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            if (!stripe) {
              await post("/api/billing", { plan });
              router.refresh();
            } else if (plan === "free") {
              const { url } = await post("/api/billing/portal");
              window.location.href = url;
              return;
            } else {
              if (subscribed && !confirm("Le changement est immédiat et la différence est calculée au prorata. Continuer ?")) return;
              const j = await post("/api/billing/checkout", { plan });
              if (j.url) {
                window.location.href = j.url;
                return;
              }
              router.refresh();
            }
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Redirection…" : label}
      </Button>
      {err && <div className="mt-2"><ErrorBox message={err} /></div>}
    </div>
  );
}

export function PortalButton() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const { url } = await post("/api/billing/portal");
            window.location.href = url;
          } catch (e) {
            setErr((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? "Redirection…" : "Gérer l'abonnement et les factures"}
      </Button>
      {err && <div className="mt-2"><ErrorBox message={err} /></div>}
    </div>
  );
}
