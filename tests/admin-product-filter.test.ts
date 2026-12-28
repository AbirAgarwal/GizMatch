import { describe, expect, it } from "vitest";
import { filterAndSortProducts, parseProductListQuery } from "@/lib/admin-product-filter";
import type { AdminProductSummary } from "@/server/catalogue-admin";

const row = (o: Partial<AdminProductSummary> & Pick<AdminProductSummary, "id" | "name">): AdminProductSummary => ({
  slug: o.name.toLowerCase().replace(/\s+/g, "-"),
  model: "M",
  brandName: "Brand",
  categoryId: "smartphones",
  categoryName: "Smartphones",
  status: "current",
  launchedOn: "2024-01-01",
  publicationStatus: "published",
  variantCount: 1,
  listingCount: 0,
  ...o,
});

const products = [
  row({ id: "1", name: "Pixel 8a", brandName: "Google", launchedOn: "2024-05-07", publicationStatus: "published", model: "Pixel 8a" }),
  row({ id: "2", name: "Galaxy A55", brandName: "Samsung", launchedOn: "2024-03-11", publicationStatus: "draft" }),
  row({ id: "3", name: "Nord CE 4", brandName: "OnePlus", launchedOn: "2024-04-01", publicationStatus: "archived" }),
];

describe("admin product list filtering", () => {
  it("returns everything with no filters, sorted by name", () => {
    expect(filterAndSortProducts(products, parseProductListQuery({})).map((p) => p.name)).toEqual(["Galaxy A55", "Nord CE 4", "Pixel 8a"]);
  });

  it("searches name, model, slug and brand case-insensitively", () => {
    const q = (s: string) => filterAndSortProducts(products, parseProductListQuery({ q: s })).map((p) => p.id);
    expect(q("PIXEL")).toEqual(["1"]);
    expect(q("samsung")).toEqual(["2"]);
    expect(q("nord-ce")).toEqual(["3"]);
    expect(q("nothing")).toEqual([]);
  });

  it("filters by brand and by publication status", () => {
    expect(filterAndSortProducts(products, parseProductListQuery({ brand: "Google" })).map((p) => p.id)).toEqual(["1"]);
    expect(filterAndSortProducts(products, parseProductListQuery({ publication: "draft" })).map((p) => p.id)).toEqual(["2"]);
  });

  it("sorts by launch date, newest first", () => {
    expect(filterAndSortProducts(products, parseProductListQuery({ sort: "launched" })).map((p) => p.id)).toEqual(["1", "3", "2"]);
  });

  it("ignores unknown sort keys and empty filters rather than failing", () => {
    const parsed = parseProductListQuery({ sort: "delete-everything", publication: "" });
    expect(parsed.sort).toBe("name");
    expect(parsed.publication).toBe("");
  });

  it("does not mutate the input list", () => {
    const copy = [...products];
    filterAndSortProducts(products, parseProductListQuery({ sort: "brand" }));
    expect(products).toEqual(copy);
  });
});
