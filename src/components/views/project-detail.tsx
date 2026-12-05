"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { fmt } from "@/lib/format";
import { Button, Card, Empty, ErrorBox, KdBadge, Position, Stat, inputCls } from "../ui";
import { MultiLine } from "../charts";
import { downloadCsv } from "../research";

export type KwRow = {
  id: string;
  keyword: string;
  volume: number | null;
  difficulty: number | null;
  history: { date: string; position: number | null; url: string | null; competitors: Record<string, number | null> }[];
};

export function ProjectDetail({ project, keywords, competitors }: { project: { id: string; name: string; domain: string }; keywords: KwRow[]; competitors: string[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  async function call(kind: string, url: string, method: string, body?: unknown) {
    setBusy(kind);
    setMsg(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      setMsg({ ok: false, text: j.error ?? "Erreur" });
      return null;
    }
    router.refresh();
    return j;
  }

  const rows = keywords.map((k) => {
    const last = k.history.at(-1);
    const prev = k.history.at(-2);
    const best = k.history.reduce<number | null>((b, h) => (h.position != null && (b == null || h.position < b) ? h.position : b), null);
    const change = last?.position != null && prev?.position != null ? prev.position - last.position : null;
    return { ...k, last, change, best };
  });

  const checked = rows.filter((r) => r.last);
  const ranked = checked.filter((r) => r.last?.position != null);
  const top3 = ranked.filter((r) => (r.last?.position ?? 101) <= 3).length;
  const top10 = ranked.filter((r) => (r.last?.position ?? 101) <= 10).length;
  const avg = ranked.length ? ranked.reduce((s, r) => s + (r.last?.position ?? 0), 0) / ranked.length : null;
  const up = rows.filter((r) => (r.change ?? 0) > 0).length;
  const down = rows.filter((r) => (r.change ?? 0) < 0).length;

  // Position moyenne par jour de relevé (non classés comptés à 101) : projet + concurrents.
  const history = useMemo(() => {
    const byDay = new Map<string, { own: number[]; comp: Record<string, number[]> }>();
    for (const k of keywords)
      for (const h of k.history) {
        const day = h.date.slice(0, 10);
        const e = byDay.get(day) ?? { own: [], comp: {} };
        e.own.push(h.position ?? 101);
        for (const c of competitors) (e.comp[c] ??= []).push(h.competitors[c] ?? 101);
        byDay.set(day, e);
      }
    const mean = (a: number[]) => (a.length ? Math.round((a.reduce((s, v) => s + v, 0) / a.length) * 10) / 10 : null);
    return [...byDay.entries()].sort().map(([day, e]) => {
      const row: Record<string, unknown> = { date: new Date(day).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }), own: mean(e.own) };
      competitors.forEach((c, i) => (row[`c${i}`] = mean(e.comp[c] ?? [])));
      return row;
    });
  }, [keywords, competitors]);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Mots-clés suivis" value={fmt(keywords.length)} hint={`${ranked.length} classés dans le top 100`} />
        <Stat label="Position moyenne" value={avg == null ? "—" : avg.toFixed(1)} hint="Sur les mots-clés classés" />
        <Stat label="Top 3 / Top 10" value={`${top3} / ${top10}`} />
        <Stat label="Évolution (dernier relevé)" value={<span><span className="text-good">▲ {up}</span> <span className="ml-2 text-bad">▼ {down}</span></span>} />
      </div>

      <Card title="Ajouter des mots-clés" subtitle="Un par ligne ou séparés par des virgules. Volume et difficulté sont récupérés automatiquement.">
        <textarea className={inputCls + " h-20 font-mono text-xs"} value={text} onChange={(e) => setText(e.target.value)} placeholder={"chaussures running\nmeilleure chaussure trail"} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            disabled={!text.trim() || !!busy}
            onClick={async () => {
              const kws = text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
              const j = await call("add", `/api/projects/${project.id}/keywords`, "POST", { keywords: kws });
              if (j) { setText(""); setMsg({ ok: true, text: `${j.added} mot(s)-clé(s) ajouté(s)` }); }
            }}
          >
            {busy === "add" ? "Ajout…" : "Ajouter"}
          </Button>
          <Button
            variant="secondary"
            disabled={!keywords.length || !!busy}
            onClick={async () => {
              const j = await call("check", `/api/projects/${project.id}/check`, "POST");
              if (j) setMsg({ ok: !j.errors.length, text: `${j.checked} position(s) relevée(s)${j.errors.length ? ` · ${j.errors.length} erreur(s)` : ""}` });
            }}
          >
            {busy === "check" ? "Relevé en cours…" : `Relever les positions (${keywords.length} crédit${keywords.length > 1 ? "s" : ""})`}
          </Button>
          {msg && (msg.ok ? <span className="text-sm text-good">{msg.text}</span> : <ErrorBox message={msg.text} />)}
        </div>
      </Card>

      {history.length > 1 && (
        <Card title="Position moyenne dans le temps" subtitle="Plus bas = mieux. Mots-clés non classés comptés en position 101.">
          <MultiLine data={history} x="date" reversed yDomain={[1, 101]} series={[{ key: "own", name: project.domain }, ...competitors.map((c, i) => ({ key: `c${i}`, name: c }))]} format={(n) => n.toFixed(1)} />
        </Card>
      )}

      {!keywords.length ? (
        <Empty title="Aucun mot-clé suivi">Ajoutez des mots-clés ci-dessus, ou depuis les pages Mots-clés, Rapport de marché et Keyword gap.</Empty>
      ) : (
        <Card
          pad={false}
          title="Positions"
          action={
            <div className="flex gap-2">
              {selected.size > 0 && (
                <Button variant="danger" className="px-2.5 py-1 text-xs" onClick={async () => { await call("del", `/api/projects/${project.id}/keywords`, "DELETE", { ids: [...selected] }); setSelected(new Set()); }}>
                  Supprimer ({selected.size})
                </Button>
              )}
              <button
                className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-ink-2 hover:bg-plane"
                onClick={() => downloadCsv(`positions-${project.domain}.csv`, rows.map((r) => ({ keyword: r.keyword, volume: r.volume, difficulty: r.difficulty, position: r.last?.position ?? "", change: r.change ?? "", best: r.best ?? "", url: r.last?.url ?? "", ...Object.fromEntries(competitors.map((c) => [c, r.last?.competitors[c] ?? ""])) })))}
              >
                Export CSV
              </button>
            </div>
          }
        >
          <div className="max-h-[640px] overflow-auto">
            <table className="data">
              <thead>
                <tr>
                  <th className="w-8"><input type="checkbox" aria-label="Tout sélectionner" checked={selected.size === rows.length} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
                  <th>Mot-clé</th>
                  <th className="num">Volume</th>
                  <th className="num">KD</th>
                  <th className="num">Position</th>
                  <th className="num">Évol.</th>
                  <th className="num">Meilleure</th>
                  {competitors.map((c) => <th key={c} className="num max-w-28 truncate" title={c}>{c}</th>)}
                  <th>URL</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><input type="checkbox" aria-label={`Sélectionner ${r.keyword}`} checked={selected.has(r.id)} onChange={() => { const s = new Set(selected); if (s.has(r.id)) s.delete(r.id); else s.add(r.id); setSelected(s); }} /></td>
                    <td><Link className="hover:text-brand hover:underline" href={`/app/serp?q=${encodeURIComponent(r.keyword)}`}>{r.keyword}</Link></td>
                    <td className="num">{fmt(r.volume)}</td>
                    <td className="num"><KdBadge value={r.difficulty} /></td>
                    <td className="num">{r.last ? <Position value={r.last.position} /> : <span className="text-xs text-ink-2">non relevé</span>}</td>
                    <td className="num text-xs">{r.change == null || r.change === 0 ? <span className="text-ink-2">—</span> : r.change > 0 ? <span className="text-good">▲ {r.change}</span> : <span className="text-bad">▼ {-r.change}</span>}</td>
                    <td className="num">{r.best ?? "—"}</td>
                    {competitors.map((c) => <td key={c} className="num">{r.last ? <Position value={r.last.competitors[c]} /> : "—"}</td>)}
                    <td className="max-w-56 truncate text-xs text-ink-2">{r.last?.url?.replace(/^https?:\/\/(www\.)?/, "") ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export function DeleteProject({ id }: { id: string }) {
  const router = useRouter();
  return (
    <Button
      variant="danger"
      onClick={async () => {
        if (!confirm("Supprimer ce projet et tout son historique ?")) return;
        await fetch(`/api/projects/${id}`, { method: "DELETE" });
        router.push("/app/projects");
        router.refresh();
      }}
    >
      Supprimer le projet
    </Button>
  );
}
