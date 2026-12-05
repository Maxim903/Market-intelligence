import { CompetitorsView } from "@/components/views/competitors";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <CompetitorsView key={q ?? ""} initial={q} />;
}
