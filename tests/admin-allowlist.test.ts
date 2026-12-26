import { describe, expect, it } from "vitest";
import { findAdminByPhone, loadAdminIdentities } from "@/server/admin-allowlist";

const env = {
  ADMIN_PHONE_1: "+919000000001",
  ADMIN_PHONE_2: "+919000000002",
} as unknown as NodeJS.ProcessEnv;

describe("administrator allowlist from the environment", () => {
  it("builds exactly the two identities configured in the environment", () => {
    const list = loadAdminIdentities(env);
    expect(list.map((a) => a.id)).toEqual(["admin-1", "admin-2"]);
    expect(list.map((a) => a.phoneE164)).toEqual(["+919000000001", "+919000000002"]);
  });

  it("returns an immutable list", () => {
    const list = loadAdminIdentities(env);
    expect(Object.isFrozen(list)).toBe(true);
    expect(Object.isFrozen(list[0])).toBe(true);
  });

  it("omits an identity whose phone variable is missing", () => {
    const list = loadAdminIdentities({ ADMIN_PHONE_1: "+919000000001" } as unknown as NodeJS.ProcessEnv);
    expect(list.map((a) => a.id)).toEqual(["admin-1"]);
  });

  it("omits an identity whose phone variable is not a valid Indian mobile number", () => {
    const list = loadAdminIdentities({
      ADMIN_PHONE_1: "+14155552671",
      ADMIN_PHONE_2: "+919000000002",
    } as unknown as NodeJS.ProcessEnv);
    expect(list.map((a) => a.id)).toEqual(["admin-2"]);
  });

  it("removes both identities if the same number is configured twice", () => {
    const list = loadAdminIdentities({
      ADMIN_PHONE_1: "+919000000001",
      ADMIN_PHONE_2: "09000000001",
    } as unknown as NodeJS.ProcessEnv);
    expect(list).toEqual([]);
  });

  it("refuses any number that is not configured, in any format", () => {
    expect(findAdminByPhone("+919000000001", env)?.id).toBe("admin-1");
    expect(findAdminByPhone("9000000002", env)?.id).toBe("admin-2");
    expect(findAdminByPhone("+919111111111", env)).toBeUndefined();
    expect(findAdminByPhone("+14155552671", env)).toBeUndefined();
    expect(findAdminByPhone(undefined, env)).toBeUndefined();
    expect(findAdminByPhone({ phone: "+919000000001" }, env)).toBeUndefined();
  });

  it("contains no quoted phone-number literal in application source", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(e.name)) files.push(full);
      }
    };
    walk(path.join(process.cwd(), "src"));
    // A quoted Indian mobile number, with or without +91, anywhere in the application source.
    const literal = /["'`]\+?(?:91)?[6-9]\d{9}["'`]/;
    const hits = files.filter((f) => literal.test(fs.readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
