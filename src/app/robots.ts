import type { MetadataRoute } from "next";
import { SITE_URL } from "@/app/layout";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/compare", "/wishlist", "/search?"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
