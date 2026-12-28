import type { Metadata } from "next";
import { loadActiveCatalogue } from "@/server/active-catalogue";
import { pageOpenGraph } from "@/lib/seo";
import Link from "next/link";
import { Breadcrumbs, ButtonLink } from "@/components/common";
import { TANTRAYANTRA_URL } from "@/components/Footer";
import { Logo } from "@/components/Logo";
import { getProducts, getCategories } from "@/lib/data";

export const metadata: Metadata = {
  title: "About GizMatch",
  description: "What GizMatch does, why it exists and how it helps Indian consumers choose electronics. A product developed under TantraYantra.",
  alternates: { canonical: "/about" },
  openGraph: pageOpenGraph({
    title: "About GizMatch",
    description: "What GizMatch does, why it exists and how it helps Indian consumers choose electronics. A product developed under TantraYantra.",
    path: "/about",
  }),
};

export default async function AboutPage() {
  await loadActiveCatalogue();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "About" }]} />
      <div className="mt-6">
        <Logo className="h-14 w-auto" />
      </div>
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">About GizMatch</h1>

      <div className="mt-8 grid gap-8 text-base leading-relaxed text-ink">
        <section aria-labelledby="what">
          <h2 id="what" className="text-xl font-bold">What GizMatch does</h2>
          <p className="mt-3 text-muted">
            GizMatch is an electronics discovery, comparison and recommendation platform for Indian consumers. You can search and browse smartphones, laptops, tablets, smartwatches, earbuds and headphones, speakers, gaming consoles and computer accessories, then compare them side by side.
          </p>
        </section>

        <section aria-labelledby="why">
          <h2 id="why" className="text-xl font-bold">Why it exists</h2>
          <p className="mt-3 text-muted">
            Choosing electronics means comparing many models, specifications and prices across different shops. Most of the time, the most useful answer is “the one that fits my use and budget”, not “the most popular one”. GizMatch is built around that question.
          </p>
        </section>

        <section aria-labelledby="how">
          <h2 id="how" className="text-xl font-bold">How it helps you choose</h2>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-muted">
            <li><span className="font-semibold text-ink">Discovery:</span> category pages, search with typo tolerance, and filters for budget, brand, RAM, storage, battery and more.</li>
            <li><span className="font-semibold text-ink">Comparison:</span> up to three products side by side, with differences and best-value indicators highlighted.</li>
            <li><span className="font-semibold text-ink">Personalised recommendations:</span> a short questionnaire per category produces the three best matches, scored transparently against the specifications we list. It explains why each product matches and where it falls short.</li>
          </ul>
        </section>

        <section aria-labelledby="honesty">
          <h2 id="honesty" className="text-xl font-bold">What we do and do not claim</h2>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-muted">
            <li>The catalogue currently holds {getProducts().length} curated products across {getCategories().length} categories. It is not the complete market.</li>
            <li>A price is shown only after it has been verified against a dated source. Until then, no price is shown. We do not show live stock or offers.</li>
            <li>Specifications are compiled for this version and are not yet verified against live listings. Where a detail is unknown, we say so instead of estimating it.</li>
            <li>Recommendation match percentages measure fit against your answers and listed specifications. They are not reviews or endorsements.</li>
          </ul>
        </section>

        <section aria-labelledby="tantra" className="rounded-2xl border border-line bg-surface p-6">
          <h2 id="tantra" className="text-xl font-bold">A product of TantraYantra</h2>
          <p className="mt-3 text-muted">
            GizMatch is a product developed under TantraYantra. It is not a separate company. Learn more about the parent brand at{" "}
            <a href={TANTRAYANTRA_URL} className="font-semibold text-ink underline" rel="noopener noreferrer">TantraYantra</a>.
          </p>
        </section>
      </div>

      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink href="/find/smartphones">Find your perfect match</ButtonLink>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold text-muted hover:text-ink">Back to home</Link>
      </div>
    </div>
  );
}
