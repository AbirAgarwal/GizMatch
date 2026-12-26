# Search Console setup

**Status:** documented. None of these steps has been carried out, because each one needs your Google account. Nothing in this repository claims that the site is verified or submitted.

## What the code already provides

| Item | Where | Notes |
| --- | --- | --- |
| Public origin | `NEXT_PUBLIC_SITE_URL` (`src/lib/site.ts`) | Defaults to `https://gizmatch.vercel.app`. Must be `https://` in production. |
| Sitemap | `/sitemap.xml` (`src/app/sitemap.ts`) | Lists the public static pages and every product and category page. |
| Robots | `/robots.txt` (`src/app/robots.ts`) | Allows public pages. Disallows `/admin`, `/admin/` and `/api/`, and names the sitemap. |
| Canonical URLs | `alternates.canonical` on each public page | Set on the legal, feedback, privacy and product pages. |
| Structured data | `src/app/layout.tsx` (website and organisation); product and breadcrumb pages | Only states what the page shows. |
| Admin noindex | `src/app/admin/layout.tsx`, `src/app/admin/login/page.tsx` | Admin pages ask search engines not to index them. |

## Steps you need to take

1. **Confirm the origin.** Decide the exact address Google should index, for example `https://gizmatch.vercel.app`. It must match `NEXT_PUBLIC_SITE_URL` in Vercel. A different host, such as `www.`, is a different property.

2. **Add a property.** In [Google Search Console](https://search.google.com/search-console), add a **URL prefix** property for that exact origin.

3. **Verify ownership.** Choose one method:
   - **DNS TXT record** on the domain. Google gives you a value. Add it at your DNS provider. This is the most durable option.
   - **HTML meta tag.** Google gives you a `google-site-verification` value. The site does **not** yet read a verification value from the environment. Once you have the value, it can be added as a server-side environment variable and output in the root metadata. Ask for that change when you are ready. Do not commit the value to source as a placeholder.

4. **Submit the sitemap.** In the property, open *Sitemaps* and submit `sitemap.xml`. The full address is `https://<your-origin>/sitemap.xml`.

5. **Check robots.** Open `https://<your-origin>/robots.txt`. It should name the sitemap and disallow `/admin` and `/api/`.

6. **Inspect key URLs.** Use *URL inspection* on `/`, `/find`, one product page, one category page and `/privacy`. Confirm that Google sees the canonical address you expect.

7. **Watch coverage.** Review *Pages* regularly. Admin pages should not appear as indexed. Fix any "Crawled, not indexed" or duplicate-canonical reports before adding more pages.

8. **Optional: Bing Webmaster Tools.** The same sitemap can be submitted there, free of charge.

## What this does not include

- No Google Analytics or other third-party tracking is added. Search Console reports come from Google's own crawl data, not from visitors' browsers.
- No paid SEO service is used.
- No backlink or ranking data is fetched automatically.

## Checking after launch

```text
https://<your-origin>/sitemap.xml        lists the expected public URLs
https://<your-origin>/robots.txt         names the sitemap, disallows /admin and /api/
https://<your-origin>/admin              redirects to sign-in and is not indexed
```
