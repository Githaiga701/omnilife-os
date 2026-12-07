import { cache } from "react";
import type { User as AuthUser } from "@supabase/supabase-js";
import { Prisma } from "@prisma/client";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";

/**
 * Returns the app's `User` row for a Supabase user, creating it if needed.
 *
 * If a row with the same email exists under another id, the Supabase account
 * was deleted and recreated. When the email is confirmed, the old row is
 * moved to the new id (foreign keys cascade), so the person keeps their data
 * instead of every page failing on the duplicate email.
 */
export async function ensureUserRow(authUser: AuthUser, name?: string | null) {
  const existing = await db.user.findUnique({ where: { id: authUser.id } });
  if (existing) return existing;

  const email = authUser.email ?? `${authUser.id}@users.omnilife.local`;
  const metadataName = authUser.user_metadata?.name;
  const displayName = name ?? (typeof metadataName === "string" ? metadataName : null);

  try {
    return await db.user.create({
      data: { id: authUser.id, email, name: displayName },
    });
  } catch (error) {
    const duplicate =
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    if (!duplicate) throw error;

    // Created by a concurrent request for the same user.
    const raced = await db.user.findUnique({ where: { id: authUser.id } });
    if (raced) return raced;

    const previous = await db.user.findUnique({ where: { email } });
    if (previous && authUser.email_confirmed_at) {
      console.warn(`[auth] Re-linking existing data for ${email} to a new Supabase account`);
      return db.user.update({
        where: { id: previous.id },
        data: { id: authUser.id, name: previous.name ?? displayName },
      });
    }
    throw new Error(
      "This email is already linked to another account record. Confirm your email address, then sign in again.",
    );
  }
}

/** Returns the signed-in user's database record, or null when nobody is signed in. */
export const getCurrentUserOrNull = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) return null;
  return ensureUserRow(authUser);
});

/** Returns the signed-in user's database record, throwing if nobody is signed in. */
export async function getCurrentUser() {
  const user = await getCurrentUserOrNull();
  if (!user) throw new Error("Not authenticated");
  return user;
}
