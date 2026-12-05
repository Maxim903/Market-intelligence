"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MARKETS } from "@/lib/locations";
import { Button, ErrorBox, Field, Input, inputCls } from "../ui";

export function NewProjectForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [location, setLocation] = useState(2250);
  const market = MARKETS.find((m) => m.code === location)!;

  if (!open) return <Button onClick={() => setOpen(true)}>Nouveau projet</Button>;

  return (
    <form
      className="w-full rounded-xl border border-line bg-white p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setErr(null);
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: f.get("name"),
            domain: f.get("domain"),
            location: Number(f.get("location")),
            language: f.get("language"),
            competitors: String(f.get("competitors") ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean),
          }),
        });
        const j = await res.json();
        setBusy(false);
        if (!res.ok) return setErr(j.error);
        router.push(`/app/projects/${j.project.id}`);
        router.refresh();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Nom du projet"><Input name="name" required placeholder="Mon site" /></Field>
        <Field label="Domaine"><Input name="domain" required placeholder="exemple.fr" /></Field>
        <Field label="Pays">
          <select name="location" className={inputCls} value={location} onChange={(e) => setLocation(Number(e.target.value))}>
            {MARKETS.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Langue">
          <select name="language" className={inputCls}>
            {market.languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </Field>
        <Field label="Concurrents à suivre (max. 5, séparés par des virgules)" className="sm:col-span-2 lg:col-span-4">
          <Input name="competitors" placeholder="concurrent1.fr, concurrent2.com" />
        </Field>
      </div>
      {err && <div className="mt-4"><ErrorBox message={err} /></div>}
      <div className="mt-4 flex gap-2">
        <Button disabled={busy}>{busy ? "Création…" : "Créer le projet"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
      </div>
    </form>
  );
}
