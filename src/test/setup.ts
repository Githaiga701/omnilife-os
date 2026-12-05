// Database tests run against TEST_DATABASE_URL, never DATABASE_URL, so a test
// run can't touch real data. Without it, database tests are skipped.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
