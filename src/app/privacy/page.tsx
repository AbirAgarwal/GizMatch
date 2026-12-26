import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/common";
import { AnalyticsOptOut } from "@/components/AnalyticsOptOut";
import { pageOpenGraph } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What GizMatch collects when you send feedback or browse, how long we keep it, what your choices are, and how to ask us about your information.",
  alternates: { canonical: "/privacy" },
  openGraph: pageOpenGraph({
    title: "Privacy Policy",
    description: "How GizMatch handles feedback, anonymous analytics and information stored in your browser.",
    path: "/privacy",
  }),
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Privacy Policy" }]} />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Privacy Policy</h1>
      <p className="mt-3 text-sm text-muted">Last updated 26 December 2026.</p>

      <div className="mt-8 grid gap-8 text-base leading-relaxed text-ink">
        <section aria-labelledby="who">
          <h2 id="who" className="text-xl font-bold">Who we are</h2>
          <p className="mt-3 text-muted">
            GizMatch is an electronics discovery website, a product of TantraYantra. It is operated by Abir Agarwal in India. GizMatch does not sell products and does not have user accounts.
          </p>
        </section>

        <section aria-labelledby="feedback-data">
          <h2 id="feedback-data" className="text-xl font-bold">1. Feedback you send us</h2>
          <p className="mt-3 text-muted">When you use the feedback form, we collect:</p>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-muted">
            <li>your full name and Indian mobile phone number (both required);</li>
            <li>your email address, only if you choose to give it;</li>
            <li>the feedback category, your message, the time you sent it, and the version of this consent wording you agreed to.</li>
          </ul>
          <p className="mt-3 text-muted">
            Administrators add a review status and internal notes to each submission. The phone number and email are visible only to signed-in GizMatch administrators. They are not shown on any public page, in search results, or in the analytics dashboards.
          </p>
          <p className="mt-3 text-muted">
            We use your details only to understand your feedback and, if necessary, to contact you about that submission. We do not use them for marketing, we do not subscribe you to any mailing list, and we do not share them with third parties for advertising or promotional messages.
          </p>
        </section>

        <section aria-labelledby="analytics">
          <h2 id="analytics" className="text-xl font-bold">2. Anonymous page analytics</h2>
          <p className="mt-3 text-muted">
            To understand which pages and products are useful, GizMatch records one anonymous event for each page you open. Each event contains:
          </p>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-muted">
            <li>the page path without any search terms or query string, and the product or category slug where applicable;</li>
            <li>a random identifier for your browser tab, held in sessionStorage, which is cleared when the tab is closed;</li>
            <li>a coarse screen-width class (mobile, tablet or desktop) and the time.</li>
          </ul>
          <p className="mt-3 text-muted">
            GizMatch does not store your IP address, browser user agent, name, account or location with these events. We do not use fingerprinting, advertising cookies or third-party analytics scripts. We also do not try to link a browser to a person across other websites.
          </p>
          <p className="mt-3 text-muted">
            Your choices: your browser's Global Privacy Control or Do Not Track setting stops recording automatically, and you can turn analytics off below.
          </p>
          <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
            <AnalyticsOptOut />
          </div>
        </section>

        <section aria-labelledby="storage">
          <h2 id="storage" className="text-xl font-bold">3. Information kept in your browser</h2>
          <p className="mt-3 text-muted">
            Some features store information only on your device, using localStorage. GizMatch's servers cannot read it. You can clear it at any time in your browser settings.
          </p>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-muted">
            <li><code>gizmatch:wishlist</code>: products you saved.</li>
            <li><code>gizmatch:compare</code>: products you selected to compare.</li>
            <li><code>gizmatch:location</code>: the location you selected, if any.</li>
            <li><code>gizmatch:search-history</code>: your recent search terms.</li>
            <li><code>gizmatch:theme</code>: your light or dark theme choice.</li>
            <li><code>gizmatch:analytics</code>: your analytics choice.</li>
          </ul>
        </section>

        <section aria-labelledby="providers">
          <h2 id="providers" className="text-xl font-bold">4. Service providers</h2>
          <p className="mt-3 text-muted">
            GizMatch is hosted on Vercel, and feedback and analytics are stored in a Supabase Postgres database. These providers process information only to run the service, under their own terms. Hosting providers may keep standard server request logs; GizMatch does not add IP addresses to its own records.
          </p>
          <p className="mt-3 text-muted">
            Product pages link to retailer websites. Those websites have their own privacy policies, and GizMatch does not pass your feedback or analytics data to them.
          </p>
        </section>

        <section aria-labelledby="retention">
          <h2 id="retention" className="text-xl font-bold">5. How long we keep information</h2>
          <ul className="mt-3 grid list-disc gap-2 pl-5 text-muted">
            <li>Feedback: until you ask us to delete it, or until we no longer need it. We review stored feedback periodically.</li>
            <li>Anonymous analytics events: up to 180 days.</li>
            <li>Temporary request-rate records: up to one day after their window closes.</li>
            <li>Administrator sessions: expire after 8 hours.</li>
          </ul>
        </section>

        <section aria-labelledby="rights">
          <h2 id="rights" className="text-xl font-bold">6. Your choices and rights</h2>
          <p className="mt-3 text-muted">
            You can ask us to show you the feedback we hold about you, correct it, or delete it. Send the request through the feedback form, choose "General suggestion", and say in your message that it is a privacy request. We may ask you to confirm your identity before we act, so that we disclose information only to the right person. We respond within the time that applicable law requires.
          </p>
          <p className="mt-3 text-muted">
            You can withdraw your consent to this policy by asking us to delete your feedback. Deleting a submission does not affect anything else you have done on the site.
          </p>
        </section>

        <section aria-labelledby="children">
          <h2 id="children" className="text-xl font-bold">7. Children</h2>
          <p className="mt-3 text-muted">
            The feedback form is intended for adults. If you are under 18, please use it only with the consent of a parent or guardian.
          </p>
        </section>

        <section aria-labelledby="security">
          <h2 id="security" className="text-xl font-bold">8. Security</h2>
          <p className="mt-3 text-muted">
            We take reasonable technical and organisational measures. Contact details are protected by server-side access controls, administrator sign-in requires a one-time code, and administrative actions are logged. No system can be guaranteed to be perfectly secure.
          </p>
        </section>

        <section aria-labelledby="law">
          <h2 id="law" className="text-xl font-bold">9. Applicable law and changes</h2>
          <p className="mt-3 text-muted">
            This policy is written with the Digital Personal Data Protection Act, 2023 in mind. We may update it when the service changes. The date at the top shows when it was last revised. Where a change is material, we will say so on this page.
          </p>
          <p className="mt-3 text-muted">
            Questions about this policy can be sent through the <Link href="/feedback" className="font-semibold underline">feedback form</Link>.
          </p>
        </section>
      </div>
    </div>
  );
}
