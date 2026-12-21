import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { Breadcrumbs } from "@/components/common";
import { WishlistView } from "@/components/WishlistView";

export const metadata: Metadata = {
  title: "Wishlist",
  description: "Your saved electronics on GizMatch. Saved items are stored in this browser only.",
  // Own canonical, so the page does not inherit the home page's. It is noindex as well.
  alternates: { canonical: "/wishlist" },
  openGraph: pageOpenGraph({
    title: "Wishlist",
    description: "Your saved electronics on GizMatch. Saved items are stored in this browser only.",
    path: "/wishlist",
  }),
  robots: { index: false, follow: true },
};

export default function WishlistPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Wishlist" }]} />
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Your wishlist</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Saved items are kept in this browser’s local storage. They are not synced across devices and there is no account system yet.
      </p>
      <div className="mt-8">
        <WishlistView />
      </div>
    </div>
  );
}
