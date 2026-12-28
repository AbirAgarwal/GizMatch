import { describe, expect, it } from "vitest";
import { loadedDatabase } from "./harness";

describe("public product sources", () => {
  it("publishes each source's type and title, and never an internal note", async () => {
    const { db } = await loadedDatabase();
    const r = await db.query<{ sources: { title: string; sourceType: string | null; url: string }[] }>(
      "select product->'sources' as sources from public.catalog_products where product->>'slug' = 'oneplus-12r'"
    );
    const sources = r.rows[0].sources;
    expect(sources.length).toBeGreaterThan(0);
    for (const s of sources) {
      expect(s).toHaveProperty("sourceType");
      expect(["manufacturer", "official_announcement", "independent_publication", null]).toContain(s.sourceType);
      expect(s).not.toHaveProperty("notes");
    }
    const manufacturer = sources.find((s) => s.url === "https://www.oneplus.in/12r/specs");
    expect(manufacturer?.sourceType).toBe("manufacturer");
  });

  it("keeps the admin note out of the public view even when a note is stored", async () => {
    const { db } = await loadedDatabase();
    await db.query("update public.product_sources set notes = 'internal only' where product_id = (select id from public.products where legacy_id = 'oneplus-12r') and removed_at is null");
    const r = await db.query<{ product: unknown }>(
      "select product from public.catalog_products where product->>'slug' = 'oneplus-12r'"
    );
    expect(JSON.stringify(r.rows[0].product)).not.toContain("internal only");
  });
});
