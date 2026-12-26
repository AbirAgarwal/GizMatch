"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { CATEGORIES } from "@/lib/data";
import { deviceClass, eventForPath, tabSessionId, trackingAllowed } from "@/lib/analytics-client";
import { isAdminPath } from "@/components/PublicChrome";

const CATEGORY_IDS = CATEGORIES.map((c) => c.id as string);

/**
 * Sends one anonymous page event per navigation. Renders nothing. Never runs on the administrator area,
 * and does nothing when the visitor has opted out or sent Global Privacy Control or Do Not Track.
 * Failures are ignored: analytics must never affect the page.
 */
export function AnalyticsBeacon() {
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    if (isAdminPath(pathname)) return;
    if (!trackingAllowed(window)) return;

    const event = eventForPath(pathname, CATEGORY_IDS);
    const body = JSON.stringify({
      ...event,
      sessionId: tabSessionId(window),
      device: deviceClass(window.innerWidth),
    });

    fetch("/api/analytics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  }, [pathname]);

  return null;
}
