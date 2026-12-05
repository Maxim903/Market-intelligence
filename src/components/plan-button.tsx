"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./ui";

export function PlanButton({ plan, current }: { plan: string; current: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (current) return <Button variant="secondary" disabled className="w-full">Plan actuel</Button>;
  return (
    <Button
      className="w-full"
      variant="secondary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) });
        setBusy(false);
        router.refresh();
      }}
    >
      {busy ? "…" : "Choisir ce plan"}
    </Button>
  );
}
