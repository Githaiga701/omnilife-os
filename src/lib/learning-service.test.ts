import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  addJournalEntryForUser,
  averageProgress,
  clampProgress,
  createLearningPathForUser,
  getStudyMinutesForUser,
  logStudySessionForUser,
  setUnitProgressForUser,
} from "@/lib/learning-service";
import { createUser, hasTestDatabase, resetDatabase } from "@/test/db";

describe("progress helpers", () => {
  it("clamps and rounds progress to 0-100", () => {
    expect(clampProgress(-5)).toBe(0);
    expect(clampProgress(42.6)).toBe(43);
    expect(clampProgress(250)).toBe(100);
    expect(clampProgress(Number.NaN)).toBe(0);
  });

  it("averages unit progress", () => {
    expect(averageProgress([])).toBe(0);
    expect(averageProgress([{ progress: 100 }, { progress: 40 }, { progress: 0 }])).toBe(47);
  });
});

describe.skipIf(!hasTestDatabase)("learning service (database)", () => {
  const userId = "user-1";

  beforeEach(async () => {
    await resetDatabase();
    await createUser(userId);
  });

  async function unitsOf(pathId: string) {
    return db.unit.findMany({ where: { learningPathId: pathId }, orderBy: { order: "asc" } });
  }

  it("recalculates path progress when a unit changes", async () => {
    const path = await createLearningPathForUser(userId, "Spanish");
    const [unit1, unit2] = await unitsOf(path.id);

    await setUnitProgressForUser({ userId, unitId: unit1.id, progress: 40 });
    let result = await setUnitProgressForUser({ userId, unitId: unit2.id, progress: 100 });

    expect(result.pathProgress).toBe(70);
    expect(result.unit.completed).toBe(true);
    expect((await db.learningPath.findUniqueOrThrow({ where: { id: path.id } })).progress).toBe(70);

    result = await setUnitProgressForUser({ userId, unitId: unit2.id, progress: 80 });
    expect(result.unit.completed).toBe(false);
    expect(result.pathProgress).toBe(60);
  });

  it("refuses to change another user's unit", async () => {
    await createUser("user-2");
    const path = await createLearningPathForUser("user-2", "Theirs");
    const [unit] = await unitsOf(path.id);

    await expect(setUnitProgressForUser({ userId, unitId: unit.id, progress: 100 }))
      .rejects.toThrow(/not found or access denied/);
  });

  it("links study sessions to their path and totals minutes per path", async () => {
    const react = await createLearningPathForUser(userId, "React");
    const spanish = await createLearningPathForUser(userId, "Spanish");
    const endedAt = new Date("2026-12-05T10:00:00.000Z");

    const { session } = await logStudySessionForUser({ userId, learningPathId: react.id, durationMins: 45, endedAt });
    await logStudySessionForUser({ userId, learningPathId: react.id, durationMins: 30 });
    await logStudySessionForUser({ userId, learningPathId: spanish.id, durationMins: 20 });

    expect(session.learningPathId).toBe(react.id);
    expect(session.startTime.toISOString()).toBe("2026-12-05T09:15:00.000Z");

    const minutes = await getStudyMinutesForUser(userId);
    expect(minutes.total).toBe(95);
    expect(minutes.byPath.get(react.id)).toBe(75);
    expect(minutes.byPath.get(spanish.id)).toBe(20);
  });

  it("saves journal entries against their path", async () => {
    const path = await createLearningPathForUser(userId, "React");

    const { entry } = await addJournalEntryForUser({ userId, learningPathId: path.id, content: "Hooks clicked today" });

    expect(entry.learningPathId).toBe(path.id);
  });

  it("refuses to log time against another user's path", async () => {
    await createUser("user-2");
    const theirs = await createLearningPathForUser("user-2", "Theirs");

    await expect(logStudySessionForUser({ userId, learningPathId: theirs.id, durationMins: 10 }))
      .rejects.toThrow(/not found or access denied/);
    await expect(addJournalEntryForUser({ userId, learningPathId: theirs.id, content: "x" }))
      .rejects.toThrow(/not found or access denied/);
  });
});
