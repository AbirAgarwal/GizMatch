import type { MetadataRoute } from "next";
import { CATEGORIES, PRODUCTS } from "@/lib/data";
import { absoluteUrl } from "@/lib/seo";

export const dynamic = "force-static";

/**
 * Only indexable pages. Pages with noindex (/search, /compare, /wishlist) are left out.
 * lastModified is set only where a real date exists (the product data date). Static and category
 * pages have none, so no date is invented: search engines ignore a lastmod that is always "today".
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const staticPaths = ["/", "/find", "/about", "/feedback", "/privacy", "/terms", "/disclaimer", "/contact", "/review-policy", "/pricing-and-product-information"];

  return [
    ...staticPaths.map((path) => ({
      url: absoluteUrl(path),
      changeFrequency: "weekly" as const,
      priority: path === "/" ? 1 : 0.6,
    })),

    ...CATEGORIES.map((c) => ({
      url: absoluteUrl(c.path),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),

    ...CATEGORIES.map((c) => ({
      url: absoluteUrl(`/find/${c.id}`),
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),

    ...PRODUCTS.map((p) => ({
      url: absoluteUrl(`/product/${p.slug}`),
      lastModified: new Date(`${p.dataCompiledOn}T00:00:00Z`),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
