# Status, verification and limitations

## What was verified in this build

- **TypeScript:** `npm run typecheck` passes with `strict` enabled.
- **Unit tests:** 31 tests pass (`npm test`). They cover dataset integrity, search (including typo tolerance and no-results), filters and sorting, and the recommendation engine (budget rules, honest shortlists, and answers changing the ranking).
- **Production build:** `npm run build` compiles and prerenders all 48 routes as static HTML.
- **Browser smoke test (local static build):**
  - Homepage renders with search, categories, the Find Your Perfect Match section, trending, popular phones and laptops, brands, recently added and the comparison introduction.
  - Smartphone questionnaire completed end to end; three recommendations appeared with match %, reasons, strengths and weaknesses.
  - Product detail page renders specs, variants, reference price, retailer section and similar products.
  - Category page sorting and the mobile filter drawer work.
  - Comparison table renders, highlights differences and marks best values.
  - No console errors were logged on the pages checked.
  - Mobile layout (375 px) checked for the homepage, category page and filter drawer.

## Not yet verified

- **Lighthouse scores.** Not run. Performance has not been measured on a real device.
- **Light mode and every dark-mode page.** Dark mode was observed on several pages. Light mode was not checked page by page.
- **All 20 items in the brief's testing checklist.** Several are covered by unit tests or the smoke test above. Others, such as "all links work" across every page and "no broken images" for all products, were not systematically crawled.
- **Accessibility audit.** Semantic markup and focus styles are in place. No automated accessibility audit was run.
- **Cross-browser testing.** Only the in-app Chromium-based browser was used.
- **Data accuracy.** Product specifications and reference prices were written from general knowledge and have **not** been checked against manufacturer pages or retailers (see [PRODUCT_DATA.md](PRODUCT_DATA.md)).

## Known limitations

- **Product photography is not included.** The brief asks for realistic product imagery. No licensed or manufacturer-supplied photos were available in the project, and this build did not download images. The unlicensed legacy images were permanently removed, and cards and pages show the neutral placeholder. New images are added only through the approval workflow (Storage, with licence, credit and source recorded). Do not add product photos under `public/`.
- **Verified ratings are not available.** No rating source is integrated, so the "highest rated" sort and the "verified rating" filter have little effect. Products show "Rating not yet verified".
- **Retailer prices, offers and stock are not captured.** Each product's retailer section lists the retailers but not prices, and links to retailer homepages rather than verified product listings.
- **Popularity ranks are editorial.**
- **Location does not change prices.** The dataset has no city-specific information, so the location selector only stores the choice and states that listings are national.
- **Wishlist and comparison are per browser.** They are not synchronised across devices, and no account system exists.
- **The catalogue is small.** 23 products across seven categories. Some categories have only three or four products, so recommendations may return fewer than three.
- **Recommendation scores are relative to the dataset.** A match percentage means how well a product fits the answers given and the specifications listed. It is not a review.
- **Within-category compare is full; cross-category compare shows only overview fields.**
- **Search uses only the local dataset.** There is no external search or live catalogue.
- **The compare button shows a browser alert** when more than three products are chosen. A toast would be better and is a candidate for a follow-up.
- **Two brand logo images** are rendered on each page, one hidden by CSS per theme. A single responsive asset would save a small amount of bandwidth.
- **Brand board copy is local only.** A full copy of the supplied brand board sits in `archive/local-reference/` on this machine for reference. That folder is listed in `.gitignore`, so the file is not committed or deployed, and it is outside `public/`, so it is not in the static build.

## Follow-up work (not in this version)

1. Verify every specification against manufacturer pages and record the URL and date for each.
2. Add licensed or manufacturer product photos and remove the placeholders.
3. Add retailer price feeds through an authorised integration, and verified product URLs.
4. Add a verified ratings source with attribution.
5. Expand the catalogue, especially speakers (the brief includes speakers but this version has no speaker category entries).
6. Run Lighthouse on the production URL and fix issues found.
7. Replace the compare alert with an inline message.
