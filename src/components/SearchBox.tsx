"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { getSuggestions } from "@/lib/search";
import { addSearchHistory, clearSearchHistory, useSearchHistory } from "@/lib/storage";
import { SearchIcon } from "@/components/icons";

export function SearchBox({ id, compact = false, initialQuery = "" }: { id: string; compact?: boolean; initialQuery?: string }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const history = useSearchHistory();

  const suggestions = useMemo(() => getSuggestions(query), [query]);
  const showHistory = open && query.trim().length === 0 && history.length > 0;
  const items: { label: string; href: string }[] = showHistory
    ? history.map((h) => ({ label: h, href: `/search?q=${encodeURIComponent(h)}` }))
    : suggestions.map((s) => ({ label: s.label, href: s.href }));
  const showList = open && items.length > 0;

  const submit = (term: string) => {
    const t = term.trim();
    if (!t) return;
    addSearchHistory(t);
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(t)}`);
  };

  return (
    <form
      role="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && items[active]) {
          const item = items[active];
          if (showHistory) submit(item.label);
          else {
            setOpen(false);
            router.push(item.href);
          }
          return;
        }
        submit(query);
      }}
    >
      <label htmlFor={id} className="sr-only">Search phones, laptops, brands and specs</label>
      <div className={`flex items-center gap-2 rounded-full border border-line bg-surface px-3 focus-within:border-electric ${compact ? "min-h-10" : "min-h-12"}`}>
        <SearchIcon className="h-4 w-4 shrink-0 text-muted" />
        <input
          id={id}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={query}
          placeholder="Search iPhone 16, MacBook Air, Sony headphones…"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(items.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(-1, i - 1));
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-ink placeholder:text-muted focus:outline-none"
        />
      </div>

      {showList && (
        <div id={listId} role="listbox" aria-label={showHistory ? "Recent searches" : "Suggestions"} className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-line bg-page shadow-xl">
          {showHistory && (
            <div className="flex items-center justify-between px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">
              <span>Recent searches</span>
              <button type="button" className="text-electric hover:underline" onMouseDown={(e) => e.preventDefault()} onClick={() => clearSearchHistory()}>
                Clear
              </button>
            </div>
          )}
          <ul className="max-h-80 overflow-auto py-2">
            {items.map((item, i) => (
              <li key={`${item.href}-${i}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <Link
                  href={item.href}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (showHistory) addSearchHistory(item.label);
                    setOpen(false);
                  }}
                  className={`block px-4 py-2.5 text-sm ${i === active ? "bg-surface-2" : "hover:bg-surface-2"}`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <noscript>
        <p className="sr-only">Search requires JavaScript; browse the category pages instead.</p>
      </noscript>
    </form>
  );
}
