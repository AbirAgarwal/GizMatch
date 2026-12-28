export interface RetailerRating {
  retailerId: string;
  score: number | null;
  reviewCount: number | null;
  productUrl: string;
  lastVerified: string;
}

export interface QualityRating {
  label: string;
  score: number;
}

export type CategoryId =
  | "smartphones"
  | "laptops"
  | "tablets"
  | "smartwatches"
  | "audio"
  | "gaming"
  | "accessories";

export type SpecValue = string | number | boolean | null;

export interface Category {
  id: CategoryId;
  name: string;
  shortName: string;
  path: string;
  description: string;
  icon: string;
  accent: string;
}

export interface Brand {
  id: string;
  name: string;
  origin: "Indian" | "International";
  website: string;
}

export interface Retailer {
  id: string;
  name: string;
  homepage: string;
}

export interface RetailerListing {
  retailerId: string;
  /** Sample price in INR. Not a live price. */
  price: number | null;
  offer: string | null;
  availability: "unknown" | "in_stock" | "out_of_stock";
  delivery: string | null;
  lastUpdated: string;
  /** Verified product listing URL. Null until a verified URL is curated. */
  url: string | null;
}

export interface Variant {
  label: string;
  priceINR: number | null;
}

export interface SourceRecord {
  /** What this source supports, e.g. "release date", "specifications". */
  covers: string;
  /** Classification of the source. Null for sources that were never classified. */
  sourceType: "manufacturer" | "official_announcement" | "independent_publication" | null;
  title: string;
  url: string;
  /** Date the page was checked (YYYY-MM-DD). */
  checkedOn: string;
}

export interface ProductImage {
  /** Address the browser loads. Null when a stored image has no public URL. */
  src: string | null;
  /** Supabase Storage bucket and object path, for images stored in the database project. */
  storageBucket: string | null;
  storagePath: string | null;
  alt: string;
  /** Page where the image was obtained. */
  sourceUrl: string | null;
  /** Name of the image author or rights holder. Null when not recorded. */
  credit: string | null;
  /** Licence name, e.g. "CC BY-SA 4.0". Null when not recorded. */
  license: string | null;
  /** Link to the licence or the file's licence page. */
  licenseUrl: string | null;
  /**
   * approved: licence recorded and checked. legacy_unverified: a row from the unlicensed legacy
   * collection, which was permanently removed. No such image is imported; the value remains only
   * for rows written before the removal.
   */
  reviewStatus: "pending" | "approved" | "rejected" | "legacy_unverified";
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  brandId: string;
  categoryId: CategoryId;
  model: string;
  keywords: string[];
  overview: string;
  keyFeatures: string[];
  pros: string[];
  cons: string[];
  /**
   * Starting price in INR, or null when no verified Indian price exists.
   * Never invent a price: null means "not verified". See `priceStatus`.
   */
  startingPriceINR: number | null;
  /**
   * "sample": illustrative value from the original dataset, not verified.
   * "verified": taken from a cited source (see `sources`).
   * "unavailable": no verified price; startingPriceINR is null.
   */
  priceStatus: "sample" | "verified" | "unavailable";
  variants: Variant[];
  /** Launch date, YYYY-MM-DD. Used for the "Newest" sort. */
  launchedOn: string;
  /** Curated editorial popularity rank (1 = most popular). */
  /** Editorial popularity rank (1 = most popular). Null when not ranked; ranked products sort first. */
  popularityRank: number | null;
  /** Official announcement date, YYYY-MM-DD. Distinct from `launchedOn` (release). Null when unknown. */
  announcedOn?: string | null;
  /** Region or market the record describes, e.g. "Global", "India", "China". Null when unknown. */
  releaseRegion?: string | null;
  /** Genuine product photos with licence details. Empty when none is verified; the UI shows a placeholder. */
  images: ProductImage[];
  /** Per-record sources used for the specification and release data. */
  sources: SourceRecord[];
  /** Verified third-party or manufacturer rating. Null when not verified. */
  verifiedRating: { score: number; scale: 5; source: string } | null;
  retailerRatings: RetailerRating[];
  qualityRatings: QualityRating[];
  /** Whether the model is a current catalogue model or discontinued. */
  status: "current" | "discontinued" | "unknown";
  specs: Record<string, SpecValue>;
  /** Retailer ids where this product is sold. Listings are built from these. */
  retailerIds: string[];
  source: {
    name: string;
    url: string | null;
  };
  /** Date the entry was compiled into this dataset (YYYY-MM-DD). Not a live-verification date. */
  dataCompiledOn: string;
}

export interface Location {
  id: string;
  name: string;
  state: string;
  isMetro: boolean;
}

export type FilterType = "range" | "select" | "boolean" | "multi";

export interface FilterOption {
  value: string | number;
  label: string;
}

export interface FilterDefinition {
  key: string;
  label: string;
  type: FilterType;
  /** Returns the value(s) a product has for this filter. */
  get: (p: Product) => SpecValue | SpecValue[] | undefined;
  options?: FilterOption[];
  unit?: string;
}

export interface RecommendationScore {
  productId: string;
  matchPercent: number;
  why: string[];
  strengths: string[];
  weaknesses: string[];
  withinBudget: boolean;
}

export interface RecommendationResult {
  ok: boolean;
  message?: string;
  results: RecommendationScore[];
}
