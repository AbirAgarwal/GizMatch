import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/LegalPage";
import { pageOpenGraph } from "@/lib/seo";

const DESCRIPTION = "What GizMatch information is and is not: accuracy, recommendations, specifications, prices and endorsements.";

export const metadata: Metadata = {
  title: "Disclaimer",
  description: DESCRIPTION,
  alternates: { canonical: "/disclaimer" },
  openGraph: pageOpenGraph({ title: "Disclaimer", description: DESCRIPTION, path: "/disclaimer" }),
};

export default function DisclaimerPage() {
  return (
    <LegalPage title="Disclaimer" updated="26 December 2026">
      <LegalSection id="information" title="1. Information only">
        <p>
          GizMatch provides general information about electronics to help you compare options. It is not professional advice of any kind.
        </p>
      </LegalSection>

      <LegalSection id="accuracy" title="2. Accuracy and currency">
        <p>
          Information can be incomplete or out of date. Before you buy, check the details with the manufacturer or retailer, including model number,
          configuration, specifications, price, stock, delivery and warranty.
        </p>
      </LegalSection>

      <LegalSection id="recommendations" title="3. Recommendations">
        <p>
          The questionnaires suggest options based only on the answers you give. A suggestion is not a guarantee of fit, performance, value or
          suitability for your needs.
        </p>
      </LegalSection>

      <LegalSection id="specs-prices" title="4. Specifications and prices">
        <p>
          Specifications and prices are shown only as far as they are recorded from a named source. See{" "}
          <Link href="/pricing-and-product-information" className="text-electric hover:underline">Pricing and product information</Link> for how this works.
        </p>
      </LegalSection>

      <LegalSection id="endorsement" title="5. No endorsement or affiliation">
        <p>
          GizMatch is not affiliated with, endorsed by or sponsored by any manufacturer or retailer named on the site.
        </p>
      </LegalSection>

      <LegalSection id="affiliate" title="6. Links">
        <p>
          The site does not currently use affiliate links. Retailer links are plain links to the retailer&apos;s site.
        </p>
      </LegalSection>

      <LegalSection id="safety" title="7. Safety and warranty">
        <p>
          Check compatibility, safety notices and warranty terms with the manufacturer before you use or charge a device.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
