# Smartphone catalogue coverage

Status as of 2026-12-21, after **Batch 1**. This report describes what is in the repository. It is not a claim about every phone ever released.

## Scope of Batch 1

- Target from the brief: about 40 modern smartphones (2019–2026).
- Delivered: **11 new phone records** with release dates and specifications taken from Wikipedia infoboxes. Each record cites its page.
- Not delivered: the rest of the target. The remaining candidates were either unavailable under the titles tried, had no usable infobox, or were not extracted in this batch. They are listed under "Researched but not included" below.
- Batch 1 does not include any new product images (see Images).

## Totals (smartphone category)

| Measure | Value |
|---|---|
| Smartphone records | 15 (4 existing + 11 new) |
| Manufacturers | 8 (Apple, Samsung, Google, OnePlus, Sony, Nothing, ASUS, Fairphone) |
| Records with a cited source | 11 of 11 new records (existing records predate source tracking) |
| Records with a verified image | 0 (the 4 existing phones have image files, but no licence is recorded) |
| Records with a verified INR price | 0 (see Pricing) |
| Records with RAM recorded | 14 of 15 (Xperia 1 V has no RAM in its source) |
| Records with storage recorded | 14 of 15 (Xperia 1 V has no storage in its source) |
| Records with battery recorded | 14 of 15 (Xperia 1 V battery is not in its source) |

### Records by manufacturer

| Manufacturer | Records | Source file |
|---|---|---|
| Samsung | 5 (4 new) | `src/data/phones/samsung.json`, `src/data/products/smartphones.json` |
| Apple | 1 (existing) | `src/data/products/smartphones.json` |
| Google | 2 (1 new) | `src/data/phones/google.json`, `src/data/products/smartphones.json` |
| OnePlus | 2 (1 new) | `src/data/phones/oneplus.json`, `src/data/products/smartphones.json` |
| Sony | 2 (new) | `src/data/phones/sony.json` |
| Nothing | 1 (new) | `src/data/phones/nothing.json` |
| ASUS | 1 (new) | `src/data/phones/asus.json` |
| Fairphone | 1 (new) | `src/data/phones/fairphone.json` |

### Release-year coverage

| Year | Records |
|---|---|
| 2019 | 0 |
| 2020 | 0 |
| 2021 | 1 |
| 2022 | 1 |
| 2023 | 5 |
| 2024 | 5 |
| 2025 | 3 |
| 2026 | 0 |

Batch 1 covers 2021–2025 only. Earlier years and 2026 have no phones yet.

### Status

| Status | Records | Meaning |
|---|---|---|
| `discontinued` | 5 | The source gives an end-of-sales date |
| `unknown` | 6 | The source gives no end-of-sales date, so the status is not asserted |
| `current` | 4 | Existing records, which predate this batch |

## Records added in Batch 1

| ID | Model | Released (source) | Source |
|---|---|---|---|
| samsung-galaxy-s21 | Galaxy S21 | 2021-01-14 | Wikipedia |
| samsung-galaxy-s23 | Galaxy S23 | 2023-02-01 | Wikipedia |
| samsung-galaxy-s24 | Galaxy S24 | 2024-01-31 | Wikipedia |
| samsung-galaxy-a55-5g | Galaxy A55 5G | 2024-03-15 | Wikipedia |
| google-pixel-9a | Pixel 9a | 2025-04-10 | Wikipedia |
| oneplus-nord-ce-3-5g | Nord CE 3 5G | 2023-07-05 | Wikipedia |
| sony-xperia-1-v | Xperia 1 V | 2023-05-11 | Wikipedia |
| sony-xperia-5-v | Xperia 5 V | 2023-10-13 | Wikipedia |
| nothing-phone-1 | Phone (1) | 2022-07-12 | Wikipedia |
| asus-rog-phone-8 | ROG Phone 8 | 2024-01-18 | Wikipedia |
| fairphone-5 | Fairphone 5 | 2023-08-30 | Wikipedia |

### Verification gaps in Batch 1

- **Sources are Wikipedia infoboxes only.** Official manufacturer spec pages have not been checked against these values. Wikipedia infobox values are a secondary source. Treat them as provisional until checked against the manufacturer page.
- **Regional variants are not separated.** Samsung S21, S23 and S24 use different chipsets by region. The records say so rather than picking one.
- **Some specs are blank on purpose.** Display details, camera, charging speed and IP rating were not in the infoboxes read, so they are `null`.
- **Some values are model-family values.** For example, the Galaxy S21 family has different battery sizes per model. The record uses the base model only.

## Pricing

- No new phone has a verified Indian price. All 11 new records have `startingPriceINR: null` and `priceStatus: "unavailable"`, and show "Price not verified".
- The 23 existing products keep their original INR values. Because they were never verified, they are labelled "(sample)" everywhere they appear. The loader sets `priceStatus` to `sample` for records that don't declare one.
- Budget filters exclude products without a verified price. Sorting by price puts unpriced products last. The recommendation engine only considers unpriced products when no budget is set.

## Images

- **No new images were added in Batch 1.** The brief asks for genuine images with verified licences. Wikimedia Commons licences were not checked per file in this batch.
- New records have no `images` entry, so the UI shows the existing placeholder ("No product images available" in the gallery and the placeholder visual on cards).
- The four existing smartphones use image files in `public/products/smartphones/`, linked from hard-coded maps in `src/components/common.tsx` and `src/components/ProductGallery.tsx`. Their licence details are not recorded in the data. This is a known gap.

## Researched but not included in Batch 1

Each of these was found in a Wikipedia infobox or looked up, but no record was added. The reasons are either no usable infobox or no verified release date in the source.

- **No infobox under the title tried:** Samsung Galaxy Z Flip6, Samsung Galaxy Z Fold6, OnePlus Nord 4, Realme GT 2 Pro, Realme 12 Pro+, Oppo Reno 11 Pro, Vivo X100 Pro, Vivo V30, iQOO 12, Honor 90, Motorola Razr 40 Ultra, Motorola Edge 50 Pro, Nothing Phone (3), Nothing Phone (3a), Lava Agni 2 5G, Nokia G22, Poco X6 Pro.
- **Infobox present, release date missing or not parsed:** Nothing Phone (2), Pixel 4a, Oppo Find X5 Pro, Huawei P40 Pro (date present; specs not extracted), Honor Magic 6 Pro, Xiaomi 14, Redmi Note 13 Pro, Poco F5.
- **Infobox present, values not yet extracted:** Apple iPhone 12, 13, 14, 15, 16e, 16 Pro, 17 and SE (3rd generation); Pixel 6, 7a, 8, 8a and 10; OnePlus 9 and 12; Xiaomi 13; Huawei Mate 60 Pro.

These are the first candidates for Batch 2.

## Duplicate check

- No duplicate product IDs or slugs across the whole catalogue (checked by `tests/phones.test.ts`).
- Samsung S21, S23 and S24 each have a single base-model record. The FE, Plus and Ultra variants are not separate records yet. Adding them is future work, with each variant as its own record.

## Repository size and deployment

- The 11 new records add about 14 KB of JSON to `src/data/phones/`. There are no new image files, so the repository and Vercel build are not materially larger.
- Product images are the main size risk for later batches. Batch 2 should store images in a folder with a licence record for each file. Large image sets should move to an external static host or CDN before the repository grows much further.

## Not yet done

- Batches covering 2019–2020, 2026, feature phones, QWERTY, flip, slider, rugged, gaming and regional-only models.
- Verification of every record against manufacturer spec pages.
- Licensed product images, with licence fields on each record.
- Expansion of the catalogue, with the remaining ~29 candidates from the brief.
