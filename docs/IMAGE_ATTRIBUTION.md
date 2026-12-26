# Image attribution

**Status:** policy written. **No product images are in the repository.** Image handling, WebP conversion and attribution records are not built yet.

## Rule

GizMatch uses an image only when it has the right to. That means one of the following:

- **Original photography** by the operator, of an item the operator owns.
- **Images licensed for reuse** by the rights holder, under terms that allow this use, with the licence recorded.
- **Openly licensed images** (for example CC BY or CC0), with the licence and attribution recorded.

GizMatch does **not** use:

- photographs copied from a retailer, a review site or a search engine without a licence;
- images taken from a manufacturer's site unless its terms allow this use, and the terms are recorded;
- images that are watermarked, or that show people without a model release, unless the release is recorded.

## Record for each image

Each image needs an attribution record with these fields:

| Field | Example |
| --- | --- |
| `file` | `public/products/<slug>/<name>.webp` |
| `productSlug` | the product it illustrates |
| `sourceUrl` | the page the image was taken from |
| `author` | the photographer or rights holder, as stated |
| `licence` | for example `CC BY 4.0`, `Licensed by permission`, `Original photography` |
| `licenceUrl` | the licence text, where one exists |
| `permissionRef` | the written permission, if one was given |
| `retrievedOn` | the date you obtained it |
| `modified` | `yes` or `no`, and what changed (for example "resized, converted to WebP") |

An image with an incomplete record is not published.

## Process (planned, not built)

1. Obtain the image under one of the rules above, and keep the original file outside the published site.
2. Create the attribution record.
3. Convert to WebP and store the converted file in the repository under the product's folder.
4. Show the attribution on the product page, with a link to the source and licence.
5. Remove the image on request, or if its licence changes.

Until this process exists, product pages show the existing placeholder visual and no photograph.

## What this document does not establish

No licence has been checked for any image, because no images have been selected. This document sets the requirements; it does not claim that any image meets them.
