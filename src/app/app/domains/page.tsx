import { DomainView } from "@/components/views/domain";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <DomainView key={q ?? ""} initial={q} />;
}
