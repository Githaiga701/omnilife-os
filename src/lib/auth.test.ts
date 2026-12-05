import { beforeEach, describe, expect, it } from "vitest";
import type { User as AuthUser } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { ensureUserRow } from "@/lib/auth";
import { createUser, hasTestDatabase, resetDatabase } from "@/test/db";

function authUser(id: string, email: string, confirmed = true): AuthUser {
  return {
    id,
    email,
    email_confirmed_at: confirmed ? new Date().toISOString() : undefined,
    user_metadata: { name: "From metadata" },
    app_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  } as AuthUser;
}

describe.skipIf(!hasTestDatabase)("ensureUserRow", () => {
  beforeEach(resetDatabase);

  it("creates the row on first sign-in, named from sign-up metadata", async () => {
    const user = await ensureUserRow(authUser("new-id", "new@test.local"));
    expect(user).toMatchObject({ id: "new-id", email: "new@test.local", name: "From metadata" });
  });

  it("returns the existing row", async () => {
    await createUser("user-1");
    const user = await ensureUserRow(authUser("user-1", "user-1@test.local"));
    expect(user.name).toBe("user-1");
    expect(await db.user.count()).toBe(1);
  });

  it("handles concurrent first requests", async () => {
    const u = authUser("racy", "racy@test.local");
    const rows = await Promise.all([ensureUserRow(u), ensureUserRow(u), ensureUserRow(u)]);
    expect(new Set(rows.map((r) => r.id))).toEqual(new Set(["racy"]));
    expect(await db.user.count()).toBe(1);
  });

  it("moves a recreated account's data to its new id", async () => {
    await createUser("old-id");
    await db.project.create({ data: { userId: "old-id", title: "Kept" } });

    const user = await ensureUserRow(authUser("new-id", "old-id@test.local"));

    expect(user.id).toBe("new-id");
    expect(await db.user.findUnique({ where: { id: "old-id" } })).toBeNull();
    expect(await db.project.findFirst({ where: { userId: "new-id" } })).toMatchObject({ title: "Kept" });
  });

  it("won't hand existing data to an unconfirmed email", async () => {
    await createUser("old-id");
    await expect(ensureUserRow(authUser("intruder", "old-id@test.local", false))).rejects.toThrow(
      /already linked/,
    );
    expect(await db.user.findUnique({ where: { id: "old-id" } })).not.toBeNull();
  });
});
