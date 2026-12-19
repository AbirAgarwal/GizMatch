"use client";

import { useEffect, useState } from "react";
import { STORAGE_KEYS, readJSON, writeJSON } from "@/lib/storage";

type Theme = "light" | "dark";

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

/** Inline script run before paint so the saved theme never flashes. Keep in sync with STORAGE_KEYS.theme. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${STORAGE_KEYS.theme}");var d=t?t==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = readJSON<Theme | null>(STORAGE_KEYS.theme, null);
    const initial: Theme = saved ?? (document.documentElement.classList.contains("dark") ? "dark" : "light");
    setTheme(initial);
    setReady(true);
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    writeJSON(STORAGE_KEYS.theme, next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-line text-ink hover:border-electric hover:text-electric"
    >
      <span aria-hidden="true" className={ready ? "text-base" : "text-base opacity-0"}>
        {theme === "dark" ? "☀" : "☾"}
      </span>
    </button>
  );
}
