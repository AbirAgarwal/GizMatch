"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminLogout() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" });
    } finally {
      // Navigate even if the request failed: the server revokes the session, and the cookie is cleared on success.
      router.replace("/admin/login");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={signOut}
      disabled={busy}
      className="mt-2 w-full rounded-lg border border-white/20 px-3 py-2 text-left text-sm font-medium text-slate-100 hover:bg-white/10 disabled:opacity-60 md:w-auto md:text-center"
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
