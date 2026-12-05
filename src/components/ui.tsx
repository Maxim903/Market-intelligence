import Link from "next/link";
import type { ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ title, subtitle, action, children, className, pad = true }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("rounded-xl border border-line bg-white", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-line bg-white px-5 py-4">
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className={cx("mt-1 text-xs", tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : "text-ink-2")}>{hint}</div>}
    </div>
  );
}

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-2">{description}</p>}
      </div>
      {children}
    </div>
  );
}

const btn = {
  primary: "bg-brand text-white hover:bg-brand-dark disabled:opacity-50",
  secondary: "border border-line bg-white text-ink hover:bg-plane disabled:opacity-50",
  ghost: "text-ink-2 hover:bg-plane hover:text-ink",
  danger: "border border-line bg-white text-bad hover:bg-red-50",
};

export function Button({ variant = "primary", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof btn }) {
  return <button {...props} className={cx("inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed", btn[variant], className)} />;
}

export function ButtonLink({ href, variant = "primary", className, children }: { href: string; variant?: keyof typeof btn; className?: string; children: ReactNode }) {
  return <Link href={href} className={cx("inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors", btn[variant], className)}>{children}</Link>;
}

export const inputCls = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none placeholder:text-zinc-400 focus:border-brand focus:ring-2 focus:ring-brand/15";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-xs font-medium text-ink-2">{label}</span>
      {children}
    </label>
  );
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium", className ?? "bg-zinc-100 text-zinc-700")}>{children}</span>;
}

const INTENT: Record<string, { label: string; cls: string }> = {
  informational: { label: "Info", cls: "bg-sky-50 text-sky-800" },
  navigational: { label: "Navig.", cls: "bg-violet-50 text-violet-800" },
  commercial: { label: "Commercial", cls: "bg-amber-50 text-amber-800" },
  transactional: { label: "Transac.", cls: "bg-emerald-50 text-emerald-800" },
};

export const INTENT_LABEL: Record<string, string> = {
  informational: "Informationnelle",
  navigational: "Navigationnelle",
  commercial: "Commerciale",
  transactional: "Transactionnelle",
  unknown: "Inconnue",
};

export function IntentBadge({ intent }: { intent: string | null }) {
  if (!intent || !INTENT[intent]) return <span className="text-ink-2">—</span>;
  return <Badge className={INTENT[intent].cls}>{INTENT[intent].label}</Badge>;
}

/** Difficulté : point coloré + valeur, jamais la couleur seule. */
export function KdBadge({ value }: { value: number | null }) {
  if (value == null) return <span className="text-ink-2">—</span>;
  const c = value < 30 ? "#0aac23" : value < 50 ? "#fbb315" : value < 70 ? "#f18a59" : "#dc3c3d";
  return (
    <span className="inline-flex items-center gap-1.5 tnum">
      <span className="h-2 w-2 rounded-full" style={{ background: c }} />
      {value}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-white px-6 py-14 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />;
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}</div>;
}

export function Position({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className="text-ink-2">&gt;100</span>;
  return <span className={cx("tnum font-medium", value <= 3 ? "text-good" : value <= 10 ? "text-ink" : "text-ink-2")}>{value}</span>;
}
