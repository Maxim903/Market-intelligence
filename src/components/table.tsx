"use client";

import { useMemo, useState } from "react";

export type SortDir = "asc" | "desc";

export function useSort<T>(rows: T[], initialKey: keyof T, initialDir: SortDir = "desc") {
  const [key, setKey] = useState<keyof T>(initialKey);
  const [dir, setDir] = useState<SortDir>(initialDir);
  const sorted = useMemo(() => {
    const out = [...rows];
    out.sort((a, b) => {
      const va = a[key] as unknown;
      const vb = b[key] as unknown;
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "fr");
      return dir === "asc" ? c : -c;
    });
    return out;
  }, [rows, key, dir]);

  function Th({ k, children, num }: { k: keyof T; children: React.ReactNode; num?: boolean }) {
    const active = k === key;
    return (
      <th className={num ? "num" : undefined} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
        <button
          className={"inline-flex items-center gap-1 uppercase hover:text-ink " + (active ? "text-ink" : "")}
          onClick={() => {
            if (active) setDir(dir === "asc" ? "desc" : "asc");
            else {
              setKey(k);
              setDir(num ? "desc" : "asc");
            }
          }}
        >
          {children}
          <span className="text-[9px]">{active ? (dir === "asc" ? "▲" : "▼") : ""}</span>
        </button>
      </th>
    );
  }

  return { sorted, Th };
}
