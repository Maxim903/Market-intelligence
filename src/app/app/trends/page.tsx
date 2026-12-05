import { TrendsView } from "@/components/views/trends";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <TrendsView key={q ?? ""} initial={q} />;
}
