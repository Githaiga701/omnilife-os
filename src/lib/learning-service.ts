import { db, type DbClient } from "@/lib/db";

export class LearningError extends Error {}

type LogStudySessionInput = {
  userId: string;
  learningPathId: string;
  durationMins: number;
  notes?: string | null;
  /** When the session ended. Defaults to now; the start is derived from the duration. */
  endedAt?: Date;
};

type AddJournalEntryInput = {
  userId: string;
  learningPathId: string;
  content: string;
};

type SetUnitProgressInput = {
  userId: string;
  unitId: string;
  /** 0-100 */
  progress: number;
};

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** A path's progress is the rounded average of its units' progress. */
export function averageProgress(units: readonly { progress: number }[]): number {
  if (units.length === 0) return 0;
  const total = units.reduce((sum, unit) => sum + clampProgress(unit.progress), 0);
  return Math.round(total / units.length);
}

export async function verifyPathOwnership(pathId: string, userId: string) {
  const path = await db.learningPath.findUnique({ where: { id: pathId } });
  if (!path || path.userId !== userId) {
    throw new LearningError("Learning path not found or access denied");
  }
  return path;
}

async function recomputePathProgress(tx: DbClient, learningPathId: string) {
  const units = await tx.unit.findMany({
    where: { learningPathId },
    select: { progress: true },
  });
  const progress = averageProgress(units);
  await tx.learningPath.update({ where: { id: learningPathId }, data: { progress } });
  return progress;
}

export async function createLearningPathForUser(userId: string, title: string) {
  return db.learningPath.create({
    data: {
      userId,
      title,
      units: {
        create: [
          { title: "Unit 1: Introduction", order: 1 },
          { title: "Unit 2: Core Concepts", order: 2 },
        ],
      },
    },
  });
}

/** Sets a unit's progress (0-100) and recalculates its learning path's progress. */
export async function setUnitProgressForUser(input: SetUnitProgressInput) {
  const progress = clampProgress(input.progress);

  return db.$transaction(async (tx) => {
    const unit = await tx.unit.findUnique({
      where: { id: input.unitId },
      include: { learningPath: true },
    });
    if (!unit || unit.learningPath.userId !== input.userId) {
      throw new LearningError("Unit not found or access denied");
    }

    const updated = await tx.unit.update({
      where: { id: unit.id },
      data: { progress, completed: progress === 100 },
    });
    const pathProgress = await recomputePathProgress(tx, unit.learningPathId);

    return { unit: updated, learningPath: unit.learningPath, pathProgress };
  });
}

export async function logStudySessionForUser(input: LogStudySessionInput) {
  const path = await verifyPathOwnership(input.learningPathId, input.userId);
  const endTime = input.endedAt ?? new Date();
  const startTime = new Date(endTime.getTime() - input.durationMins * 60_000);

  const session = await db.studySession.create({
    data: {
      userId: input.userId,
      learningPathId: path.id,
      subject: path.title,
      duration: input.durationMins,
      notes: input.notes || null,
      startTime,
      endTime,
    },
  });

  return { session, learningPath: path };
}

export async function addJournalEntryForUser(input: AddJournalEntryInput) {
  const path = await verifyPathOwnership(input.learningPathId, input.userId);
  const entry = await db.journalEntry.create({
    data: {
      userId: input.userId,
      learningPathId: path.id,
      content: input.content,
    },
  });
  return { entry, learningPath: path };
}

/** Total minutes studied per learning path, plus the overall total. */
export async function getStudyMinutesForUser(userId: string) {
  const grouped = await db.studySession.groupBy({
    by: ["learningPathId"],
    where: { userId },
    _sum: { duration: true },
  });

  const byPath = new Map<string, number>();
  let total = 0;
  for (const row of grouped) {
    const minutes = row._sum.duration ?? 0;
    total += minutes;
    if (row.learningPathId) byPath.set(row.learningPathId, minutes);
  }
  return { total, byPath };
}
