# Product data sources

GizMatch publishes only facts it can attribute. This document says where the catalogue comes from, what each field means, and what is still missing.

## Scope

- **Launch window.** Products must have launched on or after **1 January 2022**. The check uses the `launchedOn` field.
- **Exact configurations.** Each product page must describe one purchasable configuration, such as a model, storage size or colour. Different configurations are separate entries or separate variants. They are not blended.
- **No estimates.** A specification, price or rating that has no recorded source is shown as not recorded. It is never estimated, averaged or copied from a guess.

## Current state (checked 26 December 2026)

- The published snapshot, `src/generated/catalog.snapshot.json`, contains **31 products**.
- All 31 have a `launchedOn` date. The earliest is **2022-01-01**, so none falls before the window.
- No product images are present. See [IMAGE_ATTRIBUTION.md](IMAGE_ATTRIBUTION.md).
- No retailer scores or review counts are published. The retailer-rating records reference only Flipkart, and their score and review-count fields are empty.
- No prices are published as verified. Prices appear only when `priceStatus` is `verified`.

## Fields

| Field | Meaning | Shown publicly |
| --- | --- | --- |
| `launchedOn`, `announcedOn` | Dates taken from a named source | Yes, with the product |
| `releaseRegion` | Market the launch refers to | Yes |
| `specs` | Specifications with their recorded source | Yes; a missing value shows as not recorded |
| `variants` | Exact purchasable configurations | Yes |
| `startingPriceINR`, `priceStatus` | A starting price, shown only when `priceStatus` is `verified` | Only when verified, with its date |
| `retailerIds`, `retailerRatings` | Retailers with a recorded listing, and any rating from them | Links are shown; scores and counts are not published while empty |
| `qualityRatings` | Ratings from a named source | Shown only when a source is recorded |
| `sources` | The sources the record was built from | Used for attribution |
| `dataCompiledOn` | The date the record was built | Used for freshness |

`src/lib/public-catalogue.ts` (`publicLeaks`) lists any field that must not be public: unverified prices, unapproved images, and retailer scores or review counts. The snapshot export (`scripts/catalog/export-snapshot.ts`) refuses to write a snapshot with any of them, and `tests/catalog-safety.test.ts` enforces the same rule. The production build does not run the export on its own. See [Review Policy](../src/app/review-policy/page.tsx).

## Adding or changing a product

1. Find a named, dated source for each fact: the manufacturer's product page, an official specification sheet, or a retailer listing for the exact configuration.
2. Record the source in the product's `sources` field, with its address and the date you read it.
3. Record each specification with the same source. Leave a field empty if no source gives it.
4. Set `priceStatus` to `verified` only if you have a dated price from a named retailer. Otherwise leave it unverified.
5. Run the catalogue checks and the build before publishing.

The administrator product, variant, price and retailer management screens are **not built yet**. Until they are, changes are made in the catalogue source and published through the build.

## Known gaps

- **Catalogue size.** Only 31 products are published. Expanding it needs sources for each new configuration, which has not been done.
- **Retailer coverage.** Only Flipkart has a recorded listing in the rating records. Other retailers need their own listings and checks.
- **Verified prices.** None are published.
- **Reviews.** None are published. See the Review Policy.
- **Images.** None are present. See the image attribution guide.
