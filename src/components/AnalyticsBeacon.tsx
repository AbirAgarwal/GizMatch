"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getCategories } from "@/lib/data";
import { eventForPath, sendAnalyticsEvent } from "@/lib/analytics-client";
import { isAdminPath } from "@/components/PublicChrome";


/**
 * Sends one anonymous page event per navigation. Renders nothing. Never runs on the administrator area,
 * and does nothing when the visitor has opted out or sent Global Privacy Control or Do Not Track.
 * Failures are ignored: analytics must never affect the page.
 */
export function AnalyticsBeacon() {
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    if (isAdminPath(pathname)) return;
    sendAnalyticsEvent(window, eventForPath(pathname, getCategories().map((c) => c.id as string)));
  }, [pathname]);

  return null;
}
