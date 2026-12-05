import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createDbClient() {
  // The pool connects lazily, so the app still builds without DATABASE_URL;
  // queries fail with a connection error until it is set.
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 12,
  });
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

export const db = globalForPrisma.prisma ?? createDbClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

/** Either the Prisma client or the client passed to an interactive transaction. */
export type DbClient = Prisma.TransactionClient;
