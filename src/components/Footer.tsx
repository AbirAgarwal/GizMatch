import Link from "next/link";
import { getCategories } from "@/lib/data";
import { GIcon } from "@/components/Logo";

export const TANTRAYANTRA_URL = "https://tantrayantra.github.io/tantrayantra-website/";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-2">
            <GIcon className="h-8 w-auto" />
            <span className="text-lg font-bold">GizMatch</span>
          </div>
          <p className="mt-3 text-sm text-muted">Find Your Perfect Match.</p>
          <p className="mt-3 text-sm text-muted">
            Discover, compare and choose electronics that fit your needs and budget. Built for Indian consumers.
          </p>
        </div>

        <nav aria-label="Categories">
          <h2 className="text-sm font-semibold">Categories</h2>
          <ul className="mt-3 grid gap-2 text-sm text-muted">
            {getCategories().map((c) => (
              <li key={c.id}>
                <Link href={c.path} className="hover:text-ink hover:underline">{c.name}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Tools and information">
          <h2 className="text-sm font-semibold">Explore</h2>
          <ul className="mt-3 grid gap-2 text-sm text-muted">
            <li><Link href="/find/smartphones" className="hover:text-ink hover:underline">Find your perfect match</Link></li>
            <li><Link href="/compare" className="hover:text-ink hover:underline">Compare products</Link></li>
            <li><Link href="/wishlist" className="hover:text-ink hover:underline">Wishlist</Link></li>
            <li><Link href="/about" className="hover:text-ink hover:underline">About GizMatch</Link></li>
            <li><Link href="/feedback" className="hover:text-ink hover:underline">Send feedback</Link></li>
            <li><Link href="/privacy" className="hover:text-ink hover:underline">Privacy Policy</Link></li>
            <li><Link href="/terms" className="hover:text-ink hover:underline">Terms</Link></li>
            <li><Link href="/disclaimer" className="hover:text-ink hover:underline">Disclaimer</Link></li>
            <li><Link href="/review-policy" className="hover:text-ink hover:underline">Review Policy</Link></li>
            <li><Link href="/pricing-and-product-information" className="hover:text-ink hover:underline">Pricing and product information</Link></li>
            <li><Link href="/contact" className="hover:text-ink hover:underline">Contact</Link></li>
          </ul>
        </nav>

        <div>
          <h2 className="text-sm font-semibold">Data notice</h2>
          <p className="mt-3 text-sm text-muted">
            Prices are reference figures from a curated dataset and are not live. Specifications are compiled and not yet verified against live listings.
          </p>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} GizMatch. A product of TantraYantra.</p>
          <p>
            Powered by{" "}
            <a href={TANTRAYANTRA_URL} className="font-semibold text-ink hover:underline" rel="noopener noreferrer">
              TantraYantra
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
