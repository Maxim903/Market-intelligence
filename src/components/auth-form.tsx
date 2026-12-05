"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, ErrorBox, Field, Input } from "./ui";
import { Logo } from "./shell";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <form
          className="rounded-xl border border-line bg-white p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            const body = Object.fromEntries(new FormData(e.currentTarget));
            const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
            const j = await res.json().catch(() => ({}));
            setBusy(false);
            if (!res.ok) return setErr(j.error ?? "Erreur");
            const next = params.get("next");
            router.push(next?.startsWith("/app") ? next : "/app");
            router.refresh();
          }}
        >
          <h1 className="text-lg font-semibold">{signup ? "Créer un compte" : "Se connecter"}</h1>
          <p className="mt-1 text-sm text-ink-2">{signup ? "150 crédits offerts chaque mois, sans carte bancaire." : "Content de vous revoir."}</p>
          <div className="mt-5 space-y-3">
            {signup && <Field label="Nom"><Input name="name" autoComplete="name" /></Field>}
            <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
            <Field label="Mot de passe"><Input name="password" type="password" required minLength={signup ? 8 : 1} autoComplete={signup ? "new-password" : "current-password"} /></Field>
          </div>
          {err && <div className="mt-4"><ErrorBox message={err} /></div>}
          <Button className="mt-5 w-full" disabled={busy}>{busy ? "…" : signup ? "Créer mon compte" : "Se connecter"}</Button>
        </form>
        <p className="mt-4 text-center text-sm text-ink-2">
          {signup ? <>Déjà inscrit ? <Link href="/login" className="text-brand hover:underline">Se connecter</Link></> : <>Pas encore de compte ? <Link href="/signup" className="text-brand hover:underline">S'inscrire</Link></>}
        </p>
      </div>
    </div>
  );
}
