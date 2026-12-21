// Public origin of the site, without a trailing slash. Set NEXT_PUBLIC_SITE_URL to override
// (for example on a staging deployment). The default is the production address.
const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://gizmatch.vercel.app";
const SITE_URL = rawSiteUrl.replace(/\/+$/, "");

if (!/^https:\/\//.test(SITE_URL) && process.env.NODE_ENV === "production") {
  throw new Error("NEXT_PUBLIC_SITE_URL must be an https:// address in production");
}

export { SITE_URL };
