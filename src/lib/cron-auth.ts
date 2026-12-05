import { timingSafeEqual } from "node:crypto";

/**
 * Cron endpoints touch every user's data, so they fail closed: without a
 * configured CRON_SECRET, every request is rejected.
 */
export function isCronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not set; refusing cron request");
    return false;
  }

  const provided = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
