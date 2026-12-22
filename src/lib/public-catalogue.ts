/**
 * What the public website may show. One function, used by the snapshot export, the parity
 * check and the frontend, so the rule is written once.
 *
 *   Prices        Only a verified price is shown. Sample, estimated and unavailable prices
 *                 are replaced by null and the status "unavailable". Variant prices follow
 *                 the same rule.
 *   Images        Only approved images are shown. Legacy, pending and rejected images are removed.
 *   Retailer      Scores and review counts are removed. The listing URL stays, because a plain
 *   ratings       link is not a review count.
 *   Variants      Labels stay, because they describe configurations. Prices follow the rule above.
 *
 * The database view applies the same rules (see migration 20261223000100), so this function
 * is a second check, not a substitute for row-level security.
 */
import type { Product } from "../types";

export function hasVerifiedPrice(product: Pick<Product, "startingPriceINR" | "priceStatus">): boolean {
  return product.priceStatus === "verified" && product.startingPriceINR !== null;
}

/** True when at least one product has a verified price. The budget filter needs this. */
export function hasAnyVerifiedPrice(products: Pick<Product, "startingPriceINR" | "priceStatus">[]): boolean {
  return products.some(hasVerifiedPrice);
}

export function publicProduct(product: Product): Product {
  const priced = hasVerifiedPrice(product);
  return {
    ...product,
    startingPriceINR: priced ? product.startingPriceINR : null,
    priceStatus: priced ? "verified" : "unavailable",
    variants: product.variants.map((v) => ({
      label: v.label,
      priceINR: priced && v.priceINR !== null ? v.priceINR : null,
    })),
    images: product.images.filter((image) => image.reviewStatus === "approved"),
    retailerRatings: product.retailerRatings.map((rating) => ({
      ...rating,
      score: null,
      reviewCount: null,
    })),
  };
}

/**
 * Everything in a product that the public may not see. An empty list means the product is safe
 * to publish. The export refuses a snapshot with any leak, so a regression fails the build.
 */
export function publicLeaks(p: Product): string[] {
  const leaks: string[] = [];
  const priced = p.priceStatus === "verified";
  if (!priced && p.startingPriceINR !== null) leaks.push(`${p.id}: unverified starting price`);
  if (!priced && p.variants.some((v) => v.priceINR !== null)) leaks.push(`${p.id}: unverified variant price`);
  if (p.images.some((i) => i.reviewStatus !== "approved")) leaks.push(`${p.id}: image not approved`);
  if (p.retailerRatings.some((r) => r.score !== null || r.reviewCount !== null)) leaks.push(`${p.id}: retailer score or review count`);
  return leaks;
}
