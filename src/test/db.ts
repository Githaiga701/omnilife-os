import { db } from "@/lib/db";

export const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

/** Empties every table. Only ever runs against TEST_DATABASE_URL (see setup.ts). */
export async function resetDatabase() {
  if (!hasTestDatabase) throw new Error("TEST_DATABASE_URL is not set");
  await db.$executeRawUnsafe(`
    TRUNCATE "User", "Project", "Task", "Account", "Transaction", "CalendarEvent",
      "Skill", "LearningPath", "Unit", "Assignment", "Bill", "IncomeEntry",
      "JournalEntry", "StudySession", "Hobby"
    RESTART IDENTITY CASCADE
  `);
}

export async function createUser(id = "user-1") {
  return db.user.create({ data: { id, email: `${id}@test.local`, name: id } });
}
