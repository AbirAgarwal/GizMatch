import { describe, expect, it } from "vitest";
import { breadcrumbSchema, categorySchema, organizationSchema, productSchema, websiteSchema } from "@/lib/schema";
import { getCategories, getProducts, getProductsByCategory } from "@/lib/data";

describe("site schema", () => {
  it("WebSite includes the search names and a site search action", () => {
    const s = websiteSchema();
    expect(s["@type"]).toBe("WebSite");
    expect(s.alternateName).toEqual(expect.arrayContaining(["GizMatch", "Giz Match", "Gizmatch", "Giz"]));
    expect(s.potentialAction["@type"]).toBe("SearchAction");
    expect(s.potentialAction.target.urlTemplate).toMatch(/\/search\?q=\{search_term_string\}$/);
  });

  it("Organization references TantraYantra as parent", () => {
    expect(organizationSchema().parentOrganization.name).toBe("TantraYantra");
  });

  it("breadcrumbs are numbered from 1 with absolute URLs", () => {
    const b = breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Laptops", path: "/laptops" }]);
    expect(b.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(b.itemListElement[1].item).toMatch(/^https?:\/\/.+\/laptops$/);
  });
});

describe("category and product schema", () => {
  it("category ItemList lists every product in the category", () => {
    const c = getCategories().find((x) => x.id === "laptops")!;
    const list = categorySchema(c, getProductsByCategory("laptops"));
    expect(list.mainEntity.numberOfItems).toBe(getProductsByCategory("laptops").length);
  });

  it("product schema never invents offers or ratings", () => {
    for (const p of getProducts()) {
      const s = productSchema(p) as Record<string, unknown>;
      expect(s).not.toHaveProperty("offers");
      expect(s).not.toHaveProperty("aggregateRating");
      expect(s["@type"]).toBe("Product");
    }
  });
});
