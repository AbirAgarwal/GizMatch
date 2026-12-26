"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

export function AdminLoginForm() {
  const router = useRouter();
  const phoneId = useId();
  const codeId = useId();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!phone.trim() || !/^\d{6}$/.test(code.trim())) {
      setError("Enter your administrator phone number and the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ phone: phone.trim(), code: code.trim() }),
      });
      if (response.ok) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Sign-in failed. Please try again.");
      setCode("");
    } catch {
      setError("Network problem. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid w-full gap-5 rounded-2xl border border-white/10 bg-white/5 p-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">GizMatch Admin</h1>
        <p className="mt-2 text-sm text-slate-300">
          Restricted to authorised administrators. Enter your registered phone number and the current 6-digit code from your authenticator app.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>
      )}

      <div className="grid gap-1.5">
        <label htmlFor={phoneId} className="text-sm font-semibold">Administrator phone number</label>
        <input
          id={phoneId}
          type="tel"
          inputMode="tel"
          autoComplete="username"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="rounded-lg border border-white/20 bg-navy px-3 py-2.5 text-slate-100"
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={codeId} className="text-sm font-semibold">6-digit authenticator code</label>
        <input
          id={codeId}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="tracking-[0.3em] rounded-lg border border-white/20 bg-navy px-3 py-2.5 text-slate-100"
        />
      </div>

      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-mint px-4 py-2.5 font-semibold text-navy disabled:opacity-60"
      >
        {busy ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
