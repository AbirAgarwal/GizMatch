import { afterEach, describe, expect, it } from "vitest";
import brands from "../../src/data/brands.json";
import retailers from "../../src/data/retailers.json";
import { loadedDatabase } from "./harness";
import type { SqlClient } from "../../scripts/catalog/db";

const opened: SqlClient[] = [];
afterEach(async () => {
  while (opened.length) await opened.pop()!.close();
});

describe("display order of brands and retailers", () => {
  it("returns brands in the same order as the JSON catalogue", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const { rows } = await db.query<{ id: string }>("select id from public.brands order by position");
    expect(rows.map((r) => r.id)).toEqual(brands.map((b) => b.id));
  });

  it("returns retailers in the same order as the JSON catalogue", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const { rows } = await db.query<{ id: string }>("select id from public.retailers order by position");
    expect(rows.map((r) => r.id)).toEqual(retailers.map((r) => r.id));
  });
});
