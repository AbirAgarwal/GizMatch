import type { MetadataRoute } from "next";
import { getCategories, getProducts } from "@/lib/data";
import { absoluteUrl } from "@/lib/seo";
import { loadActiveCatalogue } from "@/server/active-catalogue";

export const revalidate = 300;

/**
 * Only indexable pages. Pages with noindex (/search, /compare, /wishlist) are left out.
 * lastModified is set only where a real date exists (the product data date). Static and category
 * pages have none, so no date is invented: search engines ignore a lastmod that is always "today".
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await loadActiveCatalogue();
  const staticPaths = ["/", "/find", "/about", "/feedback", "/privacy", "/terms", "/disclaimer", "/contact", "/review-policy", "/pricing-and-product-information"];

  return [
    ...staticPaths.map((path) => ({
      url: absoluteUrl(path),
      changeFrequency: "weekly" as const,
      priority: path === "/" ? 1 : 0.6,
    })),

    ...getCategories().map((c) => ({
      url: absoluteUrl(c.path),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),

    ...getCategories().map((c) => ({
      url: absoluteUrl(`/find/${c.id}`),
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),

    ...getProducts().map((p) => ({
      url: absoluteUrl(`/product/${p.slug}`),
      lastModified: new Date(`${p.dataCompiledOn}T00:00:00Z`),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
