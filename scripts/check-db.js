// Checks that DATABASE_URL (and DIRECT_URL, if set) accept connections.
// Usage: npm run db:check
require("dotenv").config({ path: [".env.local", ".env"], quiet: true });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const pg = require("pg");

async function check(label, url) {
  if (!url) {
    console.log(`- ${label}: not set, skipping`);
    return true;
  }
  console.log(`- ${label}: ${url.replace(/:[^:@/]+@/, ":****@")}`);

  const pool = new pg.Pool({ connectionString: url });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error("timed out after 10s")), 10000)),
    ]);
    console.log("  ✅ connected");
    return true;
  } catch (error) {
    console.error(`  ❌ ${error.message}`);
    return false;
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

(async () => {
  const results = [
    await check("DATABASE_URL", process.env.DATABASE_URL),
    await check("DIRECT_URL", process.env.DIRECT_URL),
  ];
  process.exit(results.every(Boolean) ? 0 : 1);
})();
