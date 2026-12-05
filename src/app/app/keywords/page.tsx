import { KeywordsView } from "@/components/views/keywords";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <KeywordsView key={q ?? ""} initial={q} />;
}
