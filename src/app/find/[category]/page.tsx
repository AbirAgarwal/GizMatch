import { notFound } from "next/navigation";
import { loadActiveCatalogue } from "@/server/active-catalogue";
import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { getCategories, getCategory } from "@/lib/data";
import { QUESTIONNAIRES } from "@/lib/questionnaires";
import { QuestionnaireWizard } from "@/components/QuestionnaireWizard";
import { Breadcrumbs } from "@/components/common";
import type { CategoryId } from "@/types";

interface Params {
  params: Promise<{ category: string }>;
}

export function generateStaticParams() {
  return getCategories().map((c) => ({ category: c.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  await loadActiveCatalogue();
  const { category } = await params;
  const c = getCategory(category);
  if (!c) return {};
  return {
    title: `Find your perfect match: ${c.name}`,
    description: `Answer a few questions and get the three best ${c.name.toLowerCase()} matches, with reasons, strengths and weaknesses.`,
    alternates: { canonical: `/find/${c.id}` },
    openGraph: pageOpenGraph({
      title: `Find your perfect match: ${c.name}`,
      description: `Answer a few questions and get the three best ${c.name.toLowerCase()} matches, with reasons, strengths and weaknesses.`,
      path: `/find/${c.id}`,
    }),
  };
}

export default async function FindPage({ params }: Params) {
  await loadActiveCatalogue();
  const { category } = await params;
  const c = getCategory(category);
  if (!c) notFound();
  const id = c.id as CategoryId;
  const q = QUESTIONNAIRES[id];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Find your perfect match", href: "/find" }, { label: c.name }]} />
      <div className="mt-4 max-w-3xl">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Find your perfect match: {c.name}</h1>
        <p className="mt-2 text-sm text-muted">{q.intro}</p>
      </div>
      <div className="mt-8">
        <QuestionnaireWizard categoryId={id} />
      </div>
    </div>
  );
}
