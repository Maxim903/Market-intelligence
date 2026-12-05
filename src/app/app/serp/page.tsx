import { SerpView } from "@/components/views/serp";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <SerpView key={q ?? ""} initial={q} />;
}
