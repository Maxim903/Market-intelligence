"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MARKETS } from "@/lib/locations";
import type { Meta } from "@/lib/dataforseo/types";
import { Badge, inputCls } from "./ui";

export type Market = { location: number; language: string };

const KEY = "mi_market";

export function useMarket(): [Market, (m: Market) => void] {
  const [m, setM] = useState<Market>({ location: 2250, language: "fr" });
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (v?.location && v?.language) setM(v);
    } catch {}
  }, []);
  const set = useCallback((v: Market) => {
    setM(v);
    localStorage.setItem(KEY, JSON.stringify(v));
  }, []);
  return [m, set];
}

export function MarketPicker({ value, onChange }: { value: Market; onChange: (m: Market) => void }) {
  const market = MARKETS.find((m) => m.code === value.location) ?? MARKETS[0];
  return (
    <div className="flex gap-2">
      <select
        aria-label="Pays"
        className={inputCls + " w-auto"}
        value={value.location}
        onChange={(e) => {
          const m = MARKETS.find((x) => x.code === Number(e.target.value))!;
          onChange({ location: m.code, language: m.languages[0].code });
        }}
      >
        {MARKETS.map((m) => (
          <option key={m.code} value={m.code}>{m.name}</option>
        ))}
      </select>
      {market.languages.length > 1 && (
        <select aria-label="Langue" className={inputCls + " w-auto"} value={value.language} onChange={(e) => onChange({ ...value, language: e.target.value })}>
          {market.languages.map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>
      )}
    </div>
  );
}

type State<T> = { data: T | null; meta: Meta | null; loading: boolean; error: string | null };

export function useResearch<T>(feature: string) {
  const [s, setS] = useState<State<T>>({ data: null, meta: null, loading: false, error: null });
  const ctrl = useRef<AbortController | null>(null);

  const run = useCallback(
    async (body: Record<string, unknown>) => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setS((p) => ({ ...p, loading: true, error: null }));
      try {
        const res = await fetch(`/api/research/${feature}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: c.signal,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? `Erreur ${res.status}`);
        setS({ data: json.data, meta: json.meta, loading: false, error: null });
        if (json.usage) window.dispatchEvent(new CustomEvent("mi:usage", { detail: json.usage }));
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setS((p) => ({ ...p, loading: false, error: (e as Error).message }));
      }
    },
    [feature],
  );

  return { ...s, run };
}

export function MetaInfo({ meta }: { meta: Meta | null }) {
  if (!meta) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-ink-2">
      {meta.mock && <Badge className="bg-amber-50 text-amber-800">Données de démo</Badge>}
      {meta.cached ? <Badge>Depuis le cache</Badge> : !meta.mock && <span>Coût API : {meta.cost.toFixed(4)} $</span>}
    </div>
  );
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = Array.isArray(v) ? v.join(" ") : v == null ? "" : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function CsvButton({ filename, rows }: { filename: string; rows: Record<string, unknown>[] }) {
  return (
    <button onClick={() => downloadCsv(filename, rows)} disabled={!rows.length} className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-ink-2 hover:bg-plane hover:text-ink disabled:opacity-40">
      Export CSV
    </button>
  );
}

/** Formulaire de recherche commun : un champ + marché + bouton. */
export function SearchBar({
  placeholder, initial, loading, onSearch, market, onMarket, button = "Analyser", hideMarket,
}: {
  placeholder: string; initial?: string; loading: boolean; onSearch: (q: string) => void;
  market: Market; onMarket: (m: Market) => void; button?: string; hideMarket?: boolean;
}) {
  const [q, setQ] = useState(initial ?? "");
  return (
    <form
      className="mb-6 flex flex-wrap gap-2 rounded-xl border border-line bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) onSearch(q.trim());
      }}
    >
      <input className={inputCls + " min-w-64 flex-1"} placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      {!hideMarket && <MarketPicker value={market} onChange={onMarket} />}
      <button disabled={loading || !q.trim()} className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50">
        {loading ? "Analyse…" : button}
      </button>
    </form>
  );
}

export function LoadingBlock() {
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-white" />)}
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-white" />
    </div>
  );
}
