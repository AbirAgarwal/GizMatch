import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/LegalPage";
import { pageOpenGraph } from "@/lib/seo";

const DESCRIPTION = "How to reach GizMatch with feedback, corrections, and privacy or legal requests.";

export const metadata: Metadata = {
  title: "Contact",
  description: DESCRIPTION,
  alternates: { canonical: "/contact" },
  openGraph: pageOpenGraph({ title: "Contact", description: DESCRIPTION, path: "/contact" }),
};

export default function ContactPage() {
  return (
    <LegalPage title="Contact" updated="26 December 2026">
      <LegalSection id="feedback" title="Feedback and corrections">
        <p>
          Use the{" "}
          <Link href="/feedback" className="text-electric hover:underline">feedback form</Link>. Your name and Indian mobile number are required.
          For a correction, name the product, the category of the problem and where the information came from.
        </p>
      </LegalSection>

      <LegalSection id="requests" title="Privacy and legal requests">
        <p>
          Send these through the feedback form and begin the message with &ldquo;Privacy request&rdquo; or &ldquo;Legal request&rdquo;. Include an email address
          if you want a written reply. The{" "}
          <Link href="/privacy" className="text-electric hover:underline">Privacy Policy</Link> explains what we hold and how to ask about it.
        </p>
      </LegalSection>

      <LegalSection id="no-address" title="Other contact details">
        <p>
          GizMatch does not yet publish a separate email address or postal address on this site. We will add one here once it is set up and checked.
          No response time is guaranteed.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
