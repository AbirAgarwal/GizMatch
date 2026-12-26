import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

/**
 * Public pages may be crawled. The administrator area and the API are kept out of search results. The
 * noindex pages (/search, /compare, /wishlist) stay crawlable on purpose: a disallowed URL is never fetched,
 * so its noindex directive would never be seen.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/admin/", "/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
