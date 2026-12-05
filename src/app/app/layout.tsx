import { requireUser } from "@/lib/auth";
import { getPlan } from "@/lib/plans";
import { getUsageSummary } from "@/lib/usage";
import { isMockMode } from "@/lib/dataforseo/client";
import { Sidebar } from "@/components/shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const usage = await getUsageSummary(user.id, user.plan);
  return (
    <div className="min-h-screen">
      <Sidebar email={user.email} planName={getPlan(user.plan).name} usage={usage} mock={isMockMode()} />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">{children}</div>
      </main>
    </div>
  );
}
