"use server";

import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  LearningPathSchema,
  JournalEntrySchema,
  StudySessionSchema,
  UnitProgressSchema,
  AssignmentStatusSchema,
  safeParse,
} from "@/lib/validation";
import { revalidateAll, handleServerError } from "@/lib/server-utils";
import {
  addJournalEntryForUser,
  createLearningPathForUser,
  logStudySessionForUser,
  setUnitProgressForUser,
} from "@/lib/learning-service";

async function verifyAssignmentOwnership(assignmentId: string, userId: string) {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: { unit: { include: { learningPath: true } } },
  });
  if (!assignment || assignment.unit.learningPath.userId !== userId) {
    throw new Error("Assignment not found or access denied");
  }
  return assignment;
}

export async function createLearningPath(formData: FormData) {
  try {
    const user = await getCurrentUser();
    const parsed = safeParse(LearningPathSchema, {
      title: formData.get("title"),
    });
    if (!parsed.success) throw new Error(parsed.error);

    await createLearningPathForUser(user.id, parsed.data.title);
    revalidateAll();
  } catch (e) {
    handleServerError(e, "createLearningPath");
    throw e;
  }
}

/** Sets a unit's progress (0-100); the learning path's progress is recalculated. */
export async function updateUnitProgress(unitId: string, progress: number) {
  try {
    const user = await getCurrentUser();
    const parsed = safeParse(UnitProgressSchema, { progress });
    if (!parsed.success) throw new Error(parsed.error);

    const { pathProgress } = await setUnitProgressForUser({
      userId: user.id,
      unitId,
      progress: parsed.data.progress,
    });
    revalidateAll();
    return { success: true as const, pathProgress };
  } catch (e) {
    return handleServerError(e, "updateUnitProgress");
  }
}

export async function toggleAssignment(assignmentId: string, status: string) {
  try {
    const user = await getCurrentUser();
    await verifyAssignmentOwnership(assignmentId, user.id);

    const parsed = AssignmentStatusSchema.safeParse(status);
    if (!parsed.success) throw new Error("Invalid status. Must be PENDING, IN_PROGRESS, or DONE");

    await db.assignment.update({
      where: { id: assignmentId },
      data: { status: parsed.data },
    });
    revalidateAll();
  } catch (e) {
    handleServerError(e, "toggleAssignment");
    throw e;
  }
}

export async function addJournalEntry(learningPathId: string, formData: FormData) {
  try {
    const user = await getCurrentUser();
    const parsed = safeParse(JournalEntrySchema, {
      content: formData.get("content"),
    });
    if (!parsed.success) throw new Error(parsed.error);

    await addJournalEntryForUser({
      userId: user.id,
      learningPathId,
      content: parsed.data.content,
    });
    revalidateAll();
  } catch (e) {
    handleServerError(e, "addJournalEntry");
    throw e;
  }
}

export async function logStudySession(learningPathId: string, durationMins: number, notes: string) {
  try {
    const user = await getCurrentUser();
    const parsed = safeParse(StudySessionSchema, { durationMins, notes });
    if (!parsed.success) throw new Error(parsed.error);

    await logStudySessionForUser({
      userId: user.id,
      learningPathId,
      durationMins: parsed.data.durationMins,
      notes: parsed.data.notes,
    });
    revalidateAll();
    return { success: true as const };
  } catch (e) {
    return handleServerError(e, "logStudySession");
  }
}
