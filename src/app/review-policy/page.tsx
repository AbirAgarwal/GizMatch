import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/LegalPage";
import { pageOpenGraph } from "@/lib/seo";

const DESCRIPTION = "How GizMatch handles ratings, review counts and reviews from other sources, and what it does not do.";

export const metadata: Metadata = {
  title: "Review Policy",
  description: DESCRIPTION,
  alternates: { canonical: "/review-policy" },
  openGraph: pageOpenGraph({ title: "Review Policy", description: DESCRIPTION, path: "/review-policy" }),
};

export default function ReviewPolicyPage() {
  return (
    <LegalPage title="Review Policy" updated="26 December 2026">
      <LegalSection id="own" title="1. What GizMatch does not do">
        <p>
          GizMatch does not write product reviews, does not award its own ratings, and does not label anything as a &ldquo;verified purchase&rdquo;.
          We do not create or imply purchases that did not happen.
        </p>
      </LegalSection>

      <LegalSection id="ratings" title="2. Ratings and review counts">
        <p>
          The published catalogue currently contains no retailer scores or review counts, so none are displayed. The catalogue export refuses to write a
          snapshot that contains one, and a test enforces the same rule.
        </p>
        <p>
          If ratings are shown in future, each will name its source, show the date it was recorded, and link to the original page.
        </p>
      </LegalSection>

      <LegalSection id="feedback" title="3. Feedback is not a review">
        <p>
          Messages sent through the feedback form are private. We do not publish them as reviews or testimonials.
        </p>
      </LegalSection>

      <LegalSection id="third-party" title="4. Reviews from other sources">
        <p>
          If reviews from another platform are ever shown, they will be genuine, attributed to the platform, dated, and linked to the original. Their
          wording will not be edited to change their meaning. A review will be removed if its source says it has been withdrawn, or if a valid complaint
          shows that it is not genuine.
        </p>
      </LegalSection>

      <LegalSection id="report" title="5. Reporting a problem">
        <p>
          If you think a rating, count or review on GizMatch is wrong, use the{" "}
          <a href="/contact" className="text-electric hover:underline">Contact</a> page.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
