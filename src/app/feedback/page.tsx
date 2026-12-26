import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/common";
import { FeedbackForm } from "@/components/FeedbackForm";
import { pageOpenGraph } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Help Us Find a Better Match",
  description: "Tell the GizMatch team about missing products, incorrect information, or your experience with search, recommendations and comparisons.",
  alternates: { canonical: "/feedback" },
  openGraph: pageOpenGraph({
    title: "Help Us Find a Better Match",
    description: "Share feedback on GizMatch: missing products, incorrect information, search, recommendations and comparisons.",
    path: "/feedback",
  }),
};

export default function FeedbackPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Feedback" }]} />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Help Us Find a Better Match.</h1>
      <p className="mt-4 text-muted">
        Tell us about a missing product, a wrong specification, a search that did not work, or anything that could make GizMatch more useful. Your feedback is saved to our database and reviewed by a GizMatch administrator.
      </p>
      <p className="mt-3 text-sm text-muted">
        Your name and phone number are required so that we can follow up. Please read the <a className="font-semibold underline" href="/privacy">Privacy Policy</a> before you send feedback.
      </p>
      <div className="mt-8">
        <FeedbackForm />
      </div>
    </div>
  );
}
