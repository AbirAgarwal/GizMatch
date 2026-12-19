# Product data

All product information lives in JSON files under `src/data`. The TypeScript types are in `src/types/index.ts`.

```
src/data/
  categories.json            Seven categories with routes and descriptions
  brands.json                Brands, origin (Indian/International), official website
  retailers.json             Retailer names and homepages (not product listings)
  locations.json             Cities and "Other city / PIN code"
  products/
    smartphones.json
    laptops.json
    tablets.json
    smartwatches.json
    audio.json
    gaming.json
    accessories.json
```

## Product record

```jsonc
{
  "id": "samsung-galaxy-s25",          // globally unique, stable; never reuse
  "slug": "samsung-galaxy-s25",        // URL: /product/<slug>; unique
  "name": "Samsung Galaxy S25",
  "brandId": "samsung",                // must exist in brands.json
  "categoryId": "smartphones",         // must exist in categories.json
  "model": "Galaxy S25",
  "keywords": ["galaxy s25", "s25"],   // extra search terms, including model numbers
  "overview": "…",                     // consumer-friendly summary
  "keyFeatures": ["…"],
  "pros": ["…"],
  "cons": ["…"],
  "startingPriceINR": 80999,           // reference price, curated sample, not live
  "variants": [{ "label": "12 GB / 256 GB", "priceINR": 80999 }],
  "launchedOn": "2025-01-22",          // YYYY-MM-DD, used for "Newest"
  "popularityRank": 1,                 // curated editorial rank, 1 = most popular
  "verifiedRating": null,              // { "score": 4.5, "scale": 5, "source": "…" } only when verified
  "status": "current",                 // "current" | "discontinued"
  "specs": { "display_in": 6.2, "…": "…" },
  "retailerIds": ["amazon-in", "flipkart", "croma", "reliance-digital"],
  "source": { "name": "Samsung India product page (specifications)", "url": "https://…" },
  "dataCompiledOn": "2026-12-20"       // when the entry was compiled into this dataset
}
```

### Specification keys

Specification keys are shared across the category's filters, spec tables and recommendation criteria. Use the existing keys where they apply; add a new key only in `lib/catalog.ts` (display and filters) and, if used for scoring, in `lib/recommend.ts`.

Unknown values are `null` (or omitted). They are shown as "Not in dataset". Never estimate a missing value. A criterion whose data is missing reports a weakness instead of a match.

Notable keys:
- Smartphones: `display_in`, `display_type`, `refresh_hz`, `processor`, `processor_family` (Apple, Snapdragon, Tensor, Exynos, MediaTek), `ram_gb`, `storage_gb`, `main_camera_mp`, `battery_mah`, `charging_w`, `wireless_charging`, `has_5g`, `os`, `weight_g`, `ip_rating`.
- Laptops: `processor`, `processor_brand` (Intel, AMD, Apple), `ram_gb`, `storage_gb`, `graphics`, `dedicated_gpu`, `display_in`, `refresh_hz`, `battery_wh`, `weight_kg`, `os`, `laptop_type`.
- Tablets: `processor`, `ram_gb`, `storage_gb`, `display_in`, `refresh_hz`, `weight_g`, `os`, `stylus_support`, `keyboard_support`, `cellular_available`.
- Smartwatches: `display_in`, `battery_life_hours`, `gps`, `ecg`, `spo2`, `compatibility` (iPhone, Android, Both), `water_resistance_atm`, `always_on_display`.
- Audio: `type` (In-ear, Over-ear), `anc`, `battery_hours`, `ldac`, `multipoint`, `usb_c`, `spatial_audio`, `water_resistance`.
- Gaming: `console_type`, `storage_gb`, `optical_drive`, `max_resolution`, `max_fps`, `ray_tracing`.
- Accessories: `type` (Mouse, External SSD), `connectivity`, `wireless`, `rechargeable`, `dpi`, `capacity_gb`, `read_mbs`, `interface`, `weight_g`.

## Identifiers

- Brand ids are lower-case, hyphenated (`apple`, `oneplus`).
- Product ids are `<brand>-<model>` where practical, and must match the slug.
- Retailer ids are used across `retailerIds` and `retailers.json`.

## Retailer listings and prices

`buildRetailerListings` creates one listing per retailer id with:

- `price: null` — no per-retailer price has been captured.
- `availability: "unknown"` — stock is never assumed.
- `offer: null` — no offer is shown unless verified.
- `url: null` — the "Visit" button links to the retailer's homepage, not to a product listing.

Only add a retailer price or a product-page URL after it has been checked against that retailer's page. Store it on the listing and update `lastUpdated`. The `RetailerListing` type already has the fields an authorised feed would need, so integration later means replacing `buildRetailerListings`.

Do not scrape retailer sites or bypass their restrictions to populate these fields.

## Sourcing and verification

- Each product has a `source` name and, where known, the manufacturer product page URL.
- `dataCompiledOn` records when the entry was added. It is not a live verification date.
- `verifiedRating` is `null` for every product in this version because no verified rating source has been integrated. Do not fill it from memory. Use only a named, linkable source.
- The current 23 entries were written during this build from general product knowledge. Their `source.url` values are each brand's official India homepage, not the specific product page. **No value has yet been checked against a live manufacturer page, and no prices have been checked against retailers.** Treat every value as provisional until it is verified. The UI says so on every product page and in the footer.

## Adding a product

1. Confirm the specifications on the manufacturer's official product page for India. Set `source.url` to that page, and `source.name` to describe what was checked.
2. Add the brand to `brands.json` if it is new.
3. Add the product to the category file in `src/data/products/`, using a unique `id` and `slug`.
4. Use `null` for anything you cannot confirm.
5. Set `dataCompiledOn` to today's date and `retailerIds` to the retailers that stock the model.
6. Run `npm test`. The data integrity tests check unique ids and slugs, known brand/category/retailer references, positive prices, date format, and that no retailer prices, URLs or ratings have been invented.
7. Run `npm run build` and check the new product page and its category listing.

## Limitations

- 23 products across seven categories are included to start the catalogue. It is not the full market and is not meant to be.
- Prices are reference figures, not live. Discounts, offers and stock are not represented.
- Popularity ranks are editorial, not measured traffic.
- Photos are not included; the site shows labelled placeholders.
