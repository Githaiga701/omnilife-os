-- AlterTable
ALTER TABLE "Account" ALTER COLUMN "balance" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "Bill" ADD COLUMN     "previousBillId" TEXT,
ALTER COLUMN "amount" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "IncomeEntry" ALTER COLUMN "totalAmount" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "amountPaid" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "JournalEntry" ADD COLUMN     "learningPathId" TEXT;

-- AlterTable
ALTER TABLE "StudySession" ADD COLUMN     "learningPathId" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "incomeEntryId" TEXT,
ALTER COLUMN "amount" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "progress" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE INDEX "Assignment_unitId_idx" ON "Assignment"("unitId");

-- CreateIndex
CREATE INDEX "Assignment_status_dueDate_idx" ON "Assignment"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_previousBillId_key" ON "Bill"("previousBillId");

-- CreateIndex
CREATE INDEX "Bill_userId_status_dueDate_idx" ON "Bill"("userId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "Bill_status_dueDate_idx" ON "Bill"("status", "dueDate");

-- CreateIndex
CREATE INDEX "CalendarEvent_userId_startTime_idx" ON "CalendarEvent"("userId", "startTime");

-- CreateIndex
CREATE INDEX "IncomeEntry_userId_status_idx" ON "IncomeEntry"("userId", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_userId_date_idx" ON "JournalEntry"("userId", "date");

-- CreateIndex
CREATE INDEX "JournalEntry_learningPathId_date_idx" ON "JournalEntry"("learningPathId", "date");

-- CreateIndex
CREATE INDEX "LearningPath_userId_idx" ON "LearningPath"("userId");

-- CreateIndex
CREATE INDEX "Project_userId_idx" ON "Project"("userId");

-- CreateIndex
CREATE INDEX "StudySession_userId_startTime_idx" ON "StudySession"("userId", "startTime");

-- CreateIndex
CREATE INDEX "StudySession_learningPathId_idx" ON "StudySession"("learningPathId");

-- CreateIndex
CREATE INDEX "Transaction_userId_date_idx" ON "Transaction"("userId", "date");

-- CreateIndex
CREATE INDEX "Transaction_accountId_idx" ON "Transaction"("accountId");

-- CreateIndex
CREATE INDEX "Transaction_incomeEntryId_idx" ON "Transaction"("incomeEntryId");

-- CreateIndex
CREATE INDEX "Unit_learningPathId_idx" ON "Unit"("learningPathId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_incomeEntryId_fkey" FOREIGN KEY ("incomeEntryId") REFERENCES "IncomeEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_previousBillId_fkey" FOREIGN KEY ("previousBillId") REFERENCES "Bill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_learningPathId_fkey" FOREIGN KEY ("learningPathId") REFERENCES "LearningPath"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySession" ADD CONSTRAINT "StudySession_learningPathId_fkey" FOREIGN KEY ("learningPathId") REFERENCES "LearningPath"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Backfill existing data
-- ---------------------------------------------------------------------------

-- Units that were checked off become 100% complete.
UPDATE "Unit" SET "progress" = 100 WHERE "completed" = true;

-- A learning path's progress is the average of its units' progress.
UPDATE "LearningPath" lp
SET "progress" = sub.avg_progress
FROM (
  SELECT "learningPathId", ROUND(AVG("progress"))::int AS avg_progress
  FROM "Unit"
  GROUP BY "learningPathId"
) sub
WHERE sub."learningPathId" = lp."id";

-- Study sessions were saved with the path title as their subject. Link each
-- one to its path when exactly one of the user's paths has that title.
UPDATE "StudySession" s
SET "learningPathId" = m."pathId"
FROM (
  SELECT "userId", "title", MIN("id") AS "pathId"
  FROM "LearningPath"
  GROUP BY "userId", "title"
  HAVING COUNT(*) = 1
) m
WHERE s."learningPathId" IS NULL
  AND s."userId" = m."userId"
  AND s."subject" = m."title";

-- Balances were never updated when transactions were recorded. Recompute
-- them from the ledger so they start out correct.
UPDATE "Account" a
SET "balance" = COALESCE(
  (SELECT SUM(t."amount") FROM "Transaction" t WHERE t."accountId" = a."id"),
  0
);
