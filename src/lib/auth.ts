import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";

/**
 * Returns the signed-in user's database record, or null when nobody is signed in.
 *
 * If Supabase knows the user but the matching `User` row is missing (for example
 * the row insert failed during signup), the row is created here so the account
 * is never left stranded.
 */
export const getCurrentUserOrNull = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) return null;

  const existing = await db.user.findUnique({ where: { id: authUser.id } });
  if (existing) return existing;

  const metadataName = authUser.user_metadata?.name;
  return db.user.upsert({
    where: { id: authUser.id },
    update: {},
    create: {
      id: authUser.id,
      email: authUser.email ?? `${authUser.id}@users.omnilife.local`,
      name: typeof metadataName === "string" ? metadataName : null,
    },
  });
});

/** Returns the signed-in user's database record, throwing if nobody is signed in. */
export async function getCurrentUser() {
  const user = await getCurrentUserOrNull();
  if (!user) throw new Error("Not authenticated");
  return user;
}
