import { SITE_URL } from "@/lib/site";
import type { Category, Product } from "@/types";
import { getBrandName, getCategory } from "@/lib/data";

/** Names people search for, used as alternate names so search engines link them to GizMatch. */
export const SITE_ALTERNATE_NAMES = [
  "GizMatch",
  "Giz Match",
  "Gizmatch",
  "GizMatch India",
  "Giz",
];

const TANTRAYANTRA_URL =
  "https://tantrayantra.github.io/tantrayantra-website/";

/** Plain-language search terms for each category, used in titles and descriptions. */
export const CATEGORY_SEARCH_TERMS: Record<string, string> = {
  smartphones: "mobile phones and smartphones",
  laptops: "laptops and notebooks",
  tablets: "tablets and iPads",
  smartwatches: "smartwatches and fitness watches",
  audio: "headphones, earbuds and speakers",
  gaming: "gaming consoles",
  accessories: "computer accessories, keyboards, mice and storage",
};

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).toString();
}

export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: "GizMatch",
    alternateName: SITE_ALTERNATE_NAMES,
    url: SITE_URL,
    description:
      "Compare and choose mobile phones, laptops, tablets, smartwatches, headphones, gaming consoles and accessories in India by your needs and budget.",
    inLanguage: "en-IN",
    publisher: { "@id": `${SITE_URL}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: "GizMatch",
    alternateName: SITE_ALTERNATE_NAMES,
    url: SITE_URL,
    logo: absoluteUrl("/branding/logo/GizMatch_Primary_Light_Exact.png"),
    description:
      "GizMatch is an electronics discovery and comparison platform for Indian consumers.",
    areaServed: "IN",
    parentOrganization: {
      "@type": "Organization",
      name: "TantraYantra",
      url: TANTRAYANTRA_URL,
    },
  };
}

export function breadcrumbSchema(
  items: { name: string; path: string }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function categorySchema(category: Category, products: Product[]) {
  const path = category.path;

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `Compare ${category.name} in India`,
    description: category.description,
    url: absoluteUrl(path),
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: products.length,
      itemListElement: products.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: absoluteUrl(`/product/${p.slug}`),
        name: p.name,
      })),
    },
  };
}

export function productSchema(product: Product) {
  const category = getCategory(product.categoryId);

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    model: product.model,
    description: product.overview,
    url: absoluteUrl(`/product/${product.slug}`),
    brand: {
      "@type": "Brand",
      name: getBrandName(product.brandId),
    },
    category: category?.name,
    releaseDate: product.launchedOn,
  };
}