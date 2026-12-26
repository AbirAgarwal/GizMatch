"use client";

import { useEffect, useState } from "react";
import { ANALYTICS_OPT_OUT_KEY, clearVisitorId } from "@/lib/analytics-client";

/** Lets a visitor turn anonymous page analytics off in this browser. Reads and writes localStorage only. */
export function AnalyticsOptOut() {
  const [optedOut, setOptedOut] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      setOptedOut(window.localStorage.getItem(ANALYTICS_OPT_OUT_KEY) === "off");
    } catch {
      setOptedOut(true);
    }
  }, []);

  function toggle() {
    const next = !optedOut;
    try {
      if (next) {
        window.localStorage.setItem(ANALYTICS_OPT_OUT_KEY, "off");
        clearVisitorId(window); // opting out also forgets the returning-visitor identifier
      }
      else window.localStorage.removeItem(ANALYTICS_OPT_OUT_KEY);
      setOptedOut(next);
    } catch {
      // Storage is blocked. Analytics already stays off in that case, so the state is unchanged.
    }
  }

  if (optedOut === null) return <p className="text-sm text-muted">Checking your setting…</p>;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <p className="text-sm text-muted">
        Anonymous page analytics on this browser: <strong className="text-ink">{optedOut ? "off" : "on"}</strong>.
      </p>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={optedOut}
        className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-surface-2"
      >
        {optedOut ? "Turn analytics on" : "Turn analytics off"}
      </button>
    </div>
  );
}
