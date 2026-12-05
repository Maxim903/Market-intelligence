"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { inputCls } from "./ui";

type P = { id: string; name: string; domain: string };

export function AddToProject({ keywords, onDone }: { keywords: string[]; onDone?: () => void }) {
  const [projects, setProjects] = useState<P[] | null>(null);
  const [pid, setPid] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/projects")
      .then((r) => r.json())
      .then((j) => {
        setProjects(j.projects ?? []);
        if (j.projects?.[0]) setPid(j.projects[0].id);
      })
      .catch(() => setProjects([]));
  }, []);

  if (projects && !projects.length)
    return <span className="text-xs text-ink-2"><Link className="text-brand underline" href="/app/projects">Créez un projet</Link> pour suivre ces mots-clés.</span>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className={inputCls + " w-auto py-1 text-xs"} value={pid} onChange={(e) => setPid(e.target.value)} disabled={!projects}>
        {projects?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.domain})</option>)}
      </select>
      <button
        disabled={!pid || !keywords.length || busy}
        className="rounded-md bg-brand px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-40"
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await fetch(`/api/projects/${pid}/keywords`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords }) });
          const j = await res.json();
          setBusy(false);
          setMsg(res.ok ? `${j.added} mot(s)-clé(s) ajouté(s)` : j.error);
          if (res.ok) onDone?.();
        }}
      >
        Suivre {keywords.length ? `(${keywords.length})` : ""}
      </button>
      {msg && <span className="text-xs text-ink-2">{msg}</span>}
    </div>
  );
}
