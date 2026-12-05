import { BacklinksView } from "@/components/views/backlinks";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <BacklinksView key={q ?? ""} initial={q} />;
}
