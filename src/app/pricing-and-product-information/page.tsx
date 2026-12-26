import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/LegalPage";
import { pageOpenGraph } from "@/lib/seo";

const DESCRIPTION = "How GizMatch records product information and prices, what dates they carry, and what is not yet verified.";

export const metadata: Metadata = {
  title: "Pricing and product information",
  description: DESCRIPTION,
  alternates: { canonical: "/pricing-and-product-information" },
  openGraph: pageOpenGraph({
    title: "Pricing and product information",
    description: DESCRIPTION,
    path: "/pricing-and-product-information",
  }),
};

export default function PricingAndProductInformationPage() {
  return (
    <LegalPage title="Pricing and product information" updated="26 December 2026">
      <LegalSection id="prices" title="1. Prices">
        <p>
          GizMatch shows a price only when it has been verified from a named source and dated. Where no verified price is recorded, the site says
          &ldquo;Not verified yet&rdquo; and does not estimate one. Prices are in Indian rupees (INR).
        </p>
      </LegalSection>

      <LegalSection id="retailers" title="2. Retailer listings">
        <p>
          A retailer link goes to a product page or a search on that retailer&apos;s site. GizMatch does not check live stock, delivery times or prices
          on retailer sites unless a check is recorded and dated. Retailers change their listings at any time.
        </p>
      </LegalSection>

      <LegalSection id="specs" title="3. Specifications">
        <p>
          Specifications are recorded from named sources, such as manufacturer pages, retailer listings or official documents. Where a specification is
          not recorded, the site shows it as not recorded. We do not fill gaps by estimate.
        </p>
      </LegalSection>

      <LegalSection id="scope" title="4. Which products are included">
        <p>
          GizMatch covers products launched from 1 January 2022 onward. Each product must match an exact purchasable configuration, such as a model,
          storage size or colour, so that a comparison refers to the same thing.
        </p>
      </LegalSection>

      <LegalSection id="corrections" title="5. Corrections">
        <p>
          If a price, specification or listing is wrong, tell us through the{" "}
          <a href="/contact" className="text-electric hover:underline">Contact</a> page. We will correct it or remove the claim.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
