import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/LegalPage";
import { pageOpenGraph } from "@/lib/seo";

const DESCRIPTION = "The terms for using GizMatch, an electronics information website.";

export const metadata: Metadata = {
  title: "Terms and Conditions",
  description: DESCRIPTION,
  alternates: { canonical: "/terms" },
  openGraph: pageOpenGraph({ title: "Terms and Conditions", description: DESCRIPTION, path: "/terms" }),
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms and Conditions" updated="26 December 2026">
      <LegalSection id="service" title="1. What GizMatch is">
        <p>
          GizMatch is an information website that helps you compare electronics. It does not sell products, take payments, hold stock or deliver goods.
          Any purchase is made with a third-party retailer, under that retailer&apos;s own terms.
        </p>
      </LegalSection>

      <LegalSection id="use" title="2. Using the site">
        <p>
          You may use GizMatch for lawful, personal purposes. Do not try to disrupt the site, get around its security or rate limits, or collect its content
          automatically in a way that places a burden on the service.
        </p>
      </LegalSection>

      <LegalSection id="feedback" title="3. Feedback you send">
        <p>
          Feedback must be your own, accurate and lawful. Do not send abusive content, false statements, or personal information about other people.
          Your name and Indian mobile number are required so that we can follow up on what you send. We store feedback as described in the{" "}
          <Link href="/privacy" className="text-electric hover:underline">Privacy Policy</Link>. Feedback is not published as a review.
        </p>
      </LegalSection>

      <LegalSection id="content" title="4. Product information">
        <p>
          Product information comes from the sources recorded for each product, as explained in{" "}
          <Link href="/pricing-and-product-information" className="text-electric hover:underline">Pricing and product information</Link> and the{" "}
          <Link href="/review-policy" className="text-electric hover:underline">Review Policy</Link>. We may correct or remove content that is wrong or unsupported.
        </p>
      </LegalSection>

      <LegalSection id="trademarks" title="5. Brand names and trademarks">
        <p>
          Product and brand names belong to their owners. GizMatch uses them only to identify products. Using a name does not mean that the owner endorses or is
          connected with GizMatch.
        </p>
      </LegalSection>

      <LegalSection id="retailers" title="6. Retailer links">
        <p>
          Links to retailers lead to sites that GizMatch does not operate or control. We do not control their prices, stock, delivery, returns or warranties.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="7. Disclaimers and liability">
        <p>
          The information on GizMatch is provided as described in the{" "}
          <Link href="/disclaimer" className="text-electric hover:underline">Disclaimer</Link>. To the extent permitted by applicable law, GizMatch is not
          liable for loss that results from relying on information on this site or from a purchase made through a retailer.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="8. Changes">
        <p>We may change these terms. The date at the top of this page shows the latest version.</p>
      </LegalSection>

      <LegalSection id="law" title="9. Governing law">
        <p>These terms are governed by the laws of India, and the courts of India have jurisdiction over disputes about them.</p>
      </LegalSection>

      <LegalSection id="contact" title="10. Contact">
        <p>
          For questions, corrections or legal and privacy requests, see the <Link href="/contact" className="text-electric hover:underline">Contact</Link> page.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
