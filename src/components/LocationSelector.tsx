"use client";

import { useEffect, useRef, useState } from "react";
import { LOCATIONS } from "@/lib/data";
import { useLocation } from "@/lib/storage";

export function isValidPin(pin: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pin);
}

export function LocationSelector() {
  const { location, save } = useLocation();
  const [open, setOpen] = useState(false);
  const [cityId, setCityId] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setCityId(location?.cityId ?? "");
      setPin(location?.pin ?? "");
      setError(null);
      setSaved(false);
    }
    // only sync the form when the panel opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const current = LOCATIONS.find((l) => l.id === location?.cityId);
  const label = current ? current.name : "Select location";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin && !isValidPin(pin)) {
      setError("Enter a valid 6-digit Indian PIN code.");
      return;
    }
    if (!cityId && !pin) {
      setError("Choose a city or enter a PIN code.");
      return;
    }
    save({ cityId: cityId || "other", pin });
    setSaved(true);
    setError(null);
    setTimeout(() => setOpen(false), 600);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm hover:border-electric"
      >
        <span aria-hidden="true">📍</span>
        <span className="max-w-[9rem] truncate">{label}</span>
      </button>

      {open && (
        <div role="dialog" aria-label="Choose your location" className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-line bg-page p-4 shadow-xl">
          <form onSubmit={submit} className="grid gap-3">
            <div>
              <label htmlFor="loc-city" className="text-sm font-semibold">City</label>
              <select
                id="loc-city"
                value={cityId}
                onChange={(e) => setCityId(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
              >
                <option value="">Choose a city</option>
                {LOCATIONS.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="loc-pin" className="text-sm font-semibold">PIN code (optional)</label>
              <input
                id="loc-pin"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                placeholder="e.g. 600001"
                className="mt-1 min-h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm"
                aria-describedby="loc-note"
              />
            </div>
            <p id="loc-note" className="text-xs text-muted">
              Retailer listings in this version are national. City selection does not fetch live city-specific prices or stock.
            </p>
            {error && <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</p>}
            {saved && <p role="status" className="text-xs font-semibold text-success">Saved on this browser.</p>}
            <button type="submit" className="min-h-10 rounded-full bg-electric px-4 text-sm font-semibold text-white hover:bg-electric/90">
              Save location
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
