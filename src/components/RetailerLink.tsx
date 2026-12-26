"use client";

import type { ReactNode } from "react";
import { sendAnalyticsEvent } from "@/lib/analytics-client";

/**
 * An outbound retailer link that records one anonymous click before the browser follows it.
 * The link is a plain link: no affiliate parameters are added.
 */
export function RetailerLink({
  href,
  productSlug,
  retailerSlug,
  className,
  children,
}: {
  href: string;
  productSlug: string;
  retailerSlug: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      rel="noopener noreferrer nofollow"
      target="_blank"
      className={className}
      onClick={() => sendAnalyticsEvent(window, { eventType: "retailer_click", productSlug, retailerSlug, path: window.location.pathname })}
    >
      {children}
    </a>
  );
}
