import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({ query: vi.fn(async () => ({ rows: [] })) }));
vi.mock("@/server/db", () => ({ getDatabase: () => ({ query }) }));

import { GET } from "@/app/api/cron/purge/route";

const SECRET = "s".repeat(32);
const request = (authorization?: string) =>
  new Request("https://gizmatch.test/api/cron/purge", { headers: authorization ? { authorization } : {} });

beforeEach(() => {
  process.env.CRON_SECRET = SECRET;
  query.mockClear();
});

describe("retention purge route", () => {
  it("refuses requests without the correct secret and runs nothing", async () => {
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request(`Bearer ${"x".repeat(32)}`))).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("runs the database purge with the correct secret", async () => {
    const response = await GET(request(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    expect(query).toHaveBeenCalledWith("select public.purge_expired_records()");
  });

  it("is unavailable when no secret is configured", async () => {
    delete process.env.CRON_SECRET;
    expect((await GET(request("Bearer anything"))).status).toBe(503);
    expect(query).not.toHaveBeenCalled();
  });
});
