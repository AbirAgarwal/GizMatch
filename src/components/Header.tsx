"use client";

import Link from "next/link";
import { useState } from "react";
import { CATEGORIES } from "@/lib/data";
import { SearchBox } from "@/components/SearchBox";
import { LocationSelector } from "@/components/LocationSelector";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import { useCompare, useWishlist } from "@/lib/storage";

export function Header() {
  const [open, setOpen] = useState(false);
  const wishlist = useWishlist();
  const compare = useCompare();

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page/95 backdrop-blur supports-[backdrop-filter]:bg-page/80">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-4">
        <Link href="/" className="shrink-0" aria-label="GizMatch home">
          <Logo className="h-9 w-auto sm:h-10" />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-5 text-sm font-medium lg:flex">
          <Link href="/find/smartphones" className="text-electric hover:underline">Find your perfect match</Link>
          <Link href="/smartphones" className="hover:text-electric">Phones</Link>
          <Link href="/laptops" className="hover:text-electric">Laptops</Link>
          <Link href="/about" className="hover:text-electric">About</Link>
        </nav>

        <div className="ml-auto hidden flex-1 justify-end md:flex md:max-w-md lg:max-w-sm">
          <SearchBox id="header-search" compact />
        </div>

        <div className="ml-auto flex items-center gap-1.5 md:ml-0">
          <div className="hidden xl:block">
            <LocationSelector />
          </div>
          <Link
            href="/compare"
            className="relative hidden min-h-10 items-center rounded-full px-3 text-sm font-medium hover:bg-surface-2 sm:inline-flex"
          >
            Compare
            {compare.ids.length > 0 && (
              <span className="ml-1.5 rounded-full bg-electric px-1.5 text-xs text-white">{compare.ids.length}</span>
            )}
          </Link>
          <Link
            href="/wishlist"
            className="relative hidden min-h-10 items-center rounded-full px-3 text-sm font-medium hover:bg-surface-2 sm:inline-flex"
          >
            Wishlist
            {wishlist.ids.length > 0 && (
              <span className="ml-1.5 rounded-full bg-violet px-1.5 text-xs text-white">{wishlist.ids.length}</span>
            )}
          </Link>
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-line lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <span aria-hidden="true" className="text-lg leading-none">{open ? "×" : "☰"}</span>
          </button>
        </div>
      </div>

      <div className="border-t border-line md:hidden">
        <div className="mx-auto max-w-7xl px-4 py-2">
          <SearchBox id="mobile-search" />
        </div>
      </div>

      {open && (
        <div id="mobile-nav" className="border-t border-line bg-page lg:hidden">
          <nav aria-label="Mobile" className="mx-auto grid max-w-7xl gap-1 px-4 py-3 text-sm">
            <Link href="/find/smartphones" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 font-semibold text-electric hover:bg-surface-2">
              Find your perfect match
            </Link>
            {CATEGORIES.map((c) => (
              <Link key={c.id} href={c.path} onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 hover:bg-surface-2">
                {c.name}
              </Link>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-1 border-t border-line pt-2">
              <Link href="/compare" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 hover:bg-surface-2">Compare ({compare.ids.length})</Link>
              <Link href="/wishlist" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 hover:bg-surface-2">Wishlist ({wishlist.ids.length})</Link>
              <Link href="/about" onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 hover:bg-surface-2">About</Link>
            </div>
            <div className="mt-2 border-t border-line pt-3 xl:hidden">
              <LocationSelector />
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
