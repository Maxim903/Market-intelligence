import { MarketView } from "@/components/views/market";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <MarketView key={q ?? ""} initial={q} />;
}
