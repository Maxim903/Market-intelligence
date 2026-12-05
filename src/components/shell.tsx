"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cx } from "./ui";

const NAV = [
  { section: "Accueil", items: [{ href: "/app", label: "Vue d'ensemble" }] },
  {
    section: "Intelligence de marché",
    items: [
      { href: "/app/market", label: "Rapport de marché" },
      { href: "/app/keywords", label: "Mots-clés" },
      { href: "/app/trends", label: "Tendances" },
      { href: "/app/serp", label: "Analyse SERP" },
    ],
  },
  {
    section: "Concurrence",
    items: [
      { href: "/app/domains", label: "Analyse de domaine" },
      { href: "/app/competitors", label: "Concurrents & gap" },
      { href: "/app/backlinks", label: "Backlinks" },
    ],
  },
  { section: "Suivi", items: [{ href: "/app/projects", label: "Projets & positions" }] },
  { section: "Données", items: [{ href: "/app/data", label: "Qualité & entrepôt" }, { href: "/app/settings", label: "Plan & facturation" }] },
];

type Usage = { used: number; limit: number; remaining: number };

export function Sidebar({ email, planName, usage: initial, mock }: { email: string; planName: string; usage: Usage; mock: boolean }) {
  const path = usePathname();
  const [usage, setUsage] = useState(initial);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const h = (e: Event) => setUsage((e as CustomEvent<Usage>).detail);
    window.addEventListener("mi:usage", h);
    return () => window.removeEventListener("mi:usage", h);
  }, []);
  useEffect(() => setOpen(false), [path]);

  const ratio = Math.min(1, usage.used / Math.max(1, usage.limit));

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white px-4 py-3 lg:hidden">
        <Logo />
        <button onClick={() => setOpen(!open)} className="rounded-md border border-line px-2.5 py-1 text-sm">Menu</button>
      </div>
      <aside className={cx("fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-white transition-transform lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="px-5 py-5"><Logo /></div>
        <nav className="flex-1 overflow-y-auto px-3">
          {NAV.map((g) => (
            <div key={g.section} className="mb-5">
              <div className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">{g.section}</div>
              {g.items.map((i) => {
                const active = i.href === "/app" ? path === "/app" : path.startsWith(i.href);
                return (
                  <Link key={i.href} href={i.href} className={cx("block rounded-md px-2 py-1.5 text-sm", active ? "bg-brand-soft font-medium text-brand-dark" : "text-ink-2 hover:bg-plane hover:text-ink")}>
                    {i.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-4">
          {mock && (
            <div className="mb-3 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
              Mode démo : configurez vos identifiants DataForSEO pour des données réelles.
            </div>
          )}
          <Link href="/app/settings" className="block rounded-md p-1 hover:bg-plane">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Crédits · {planName}</span>
              <span className="text-ink-2 tnum">{usage.used} / {usage.limit}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-zinc-100">
              <div className="h-1.5 rounded-full" style={{ width: `${ratio * 100}%`, background: ratio > 0.9 ? "#dc3c3d" : "#257de0" }} />
            </div>
            <div className="mt-2 truncate text-xs text-ink-2">{email}</div>
          </Link>
          <form action="/api/auth/logout" method="post">
            <button className="mt-1 w-full rounded-md px-1 py-1 text-left text-xs text-ink-2 hover:text-ink">Se déconnecter</button>
          </form>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/20 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
        <rect x="2" y="13" width="4" height="9" rx="1.5" fill="#84b9f3" />
        <rect x="10" y="8" width="4" height="14" rx="1.5" fill="#338ced" />
        <rect x="18" y="2" width="4" height="20" rx="1.5" fill="#1757ac" />
      </svg>
      Marketscope
    </Link>
  );
}
