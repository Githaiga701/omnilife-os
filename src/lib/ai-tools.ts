import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  createBillForUser,
  createIncomeEntryForUser,
  logIncomePaymentForUser,
  markBillPaidForUser,
} from "@/lib/finance-service";
import {
  addJournalEntryForUser,
  getStudyMinutesForUser,
  logStudySessionForUser,
  setUnitProgressForUser,
} from "@/lib/learning-service";
import { formatMoney, moneyToNumber, toMoney } from "@/lib/money";

const MAX_AMOUNT = 999_999_999;

function failure(action: string, e: unknown) {
  return { error: `Failed to ${action}: ${e instanceof Error ? e.message : "Unknown error"}` };
}

function parseDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Builds the AI tool set bound to one authenticated user. The caller is
 * responsible for authenticating; every tool reads and writes only that
 * user's records, through the same services the UI uses.
 */
export function createOmniTools(userId: string) {
  return {
    getLearningPaths: tool({
      description: "Retrieve all learning paths with their progress (0-100), total minutes studied, units (each with progress 0-100) and assignments. Use this before making any learning-related changes.",
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const [paths, minutes] = await Promise.all([
            db.learningPath.findMany({
              where: { userId },
              include: {
                units: {
                  orderBy: { order: "asc" },
                  include: { assignments: true },
                },
              },
            }),
            getStudyMinutesForUser(userId),
          ]);
          return paths.map(p => ({
            id: p.id,
            title: p.title,
            progress: p.progress,
            minutesStudied: minutes.byPath.get(p.id) ?? 0,
            units: p.units.map(u => ({
              id: u.id,
              title: u.title,
              progress: u.progress,
              assignments: u.assignments.map(a => ({ id: a.id, title: a.title, dueDate: a.dueDate, status: a.status })),
            })),
          }));
        } catch (e) {
          return failure("fetch learning paths", e);
        }
      },
    }),

    getBills: tool({
      description: "Retrieve all bills (payables) for the current user, including unpaid, overdue, and paid bills. Use this before making any finance-related changes.",
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const bills = await db.bill.findMany({
            where: { userId },
            orderBy: { dueDate: "asc" },
          });
          return bills.map(b => ({
            id: b.id,
            name: b.title,
            amount: moneyToNumber(b.amount),
            status: b.status,
            dueDate: b.dueDate,
            isRecurring: b.isRecurring,
            frequency: b.frequency,
          }));
        } catch (e) {
          return failure("fetch bills", e);
        }
      },
    }),

    getIncomeEntries: tool({
      description: "Retrieve all income entries (receivables) for the current user. Use this to see pending or partial payments.",
      inputSchema: z.object({}),
      execute: async () => {
        try {
          const incomes = await db.incomeEntry.findMany({
            where: { userId },
            orderBy: { dueDate: "asc" },
          });
          return incomes.map(i => ({
            id: i.id,
            sourceName: i.sourceName,
            totalAmount: moneyToNumber(i.totalAmount),
            amountPaid: moneyToNumber(i.amountPaid),
            remaining: toMoney(i.totalAmount).minus(toMoney(i.amountPaid)).toNumber(),
            status: i.status,
            dueDate: i.dueDate,
          }));
        } catch (e) {
          return failure("fetch income entries", e);
        }
      },
    }),

    logStudySession: tool({
      description: "Log a study session for a specific learning path. Use when the user mentions studying, spending time learning, or doing a pomodoro session.",
      inputSchema: z.object({
        learningPathId: z.string().describe("The ID of the learning path being studied"),
        durationMins: z.number().int().positive().max(1440).describe("Duration of the study session in whole minutes (max 1440)"),
        notes: z.string().max(5000).optional().describe("Optional notes about what was studied"),
      }),
      execute: async ({ learningPathId, durationMins, notes }) => {
        try {
          const { session, learningPath } = await logStudySessionForUser({
            userId,
            learningPathId,
            durationMins,
            notes,
          });
          return { success: true, message: `Logged ${durationMins} minutes of study time for ${learningPath.title}.`, sessionId: session.id };
        } catch (e) {
          return failure("log study session", e);
        }
      },
    }),

    toggleAssignment: tool({
      description: "Update assignment status. Supports PENDING, IN_PROGRESS, and DONE. Use when the user says they started, finished, or submitted an assignment.",
      inputSchema: z.object({
        assignmentId: z.string().describe("The ID of the assignment to update"),
        status: z.enum(["PENDING", "IN_PROGRESS", "DONE"]).describe("The new status: PENDING, IN_PROGRESS, or DONE"),
      }),
      execute: async ({ assignmentId, status }) => {
        try {
          const assignment = await db.assignment.findUnique({
            where: { id: assignmentId },
            include: { unit: { include: { learningPath: true } } },
          });
          if (!assignment || assignment.unit.learningPath.userId !== userId) {
            return { error: "Assignment not found or access denied" };
          }
          await db.assignment.update({
            where: { id: assignmentId },
            data: { status },
          });
          return { success: true, message: `Assignment set to ${status}.` };
        } catch (e) {
          return failure("update assignment", e);
        }
      },
    }),

    updateUnitProgress: tool({
      description: "Set how far along a unit is, from 0 to 100 percent. Use 100 when the user finished a unit and 0 to reset it. The learning path's overall progress is recalculated automatically.",
      inputSchema: z.object({
        unitId: z.string().describe("The ID of the unit to update"),
        progress: z.number().int().min(0).max(100).describe("Progress percentage, 0-100"),
      }),
      execute: async ({ unitId, progress }) => {
        try {
          const { unit, learningPath, pathProgress } = await setUnitProgressForUser({ userId, unitId, progress });
          return {
            success: true,
            message: `${unit.title} is now ${unit.progress}% complete. ${learningPath.title} is ${pathProgress}% complete overall.`,
          };
        } catch (e) {
          return failure("update unit", e);
        }
      },
    }),

    addJournalEntry: tool({
      description: "Create a new journal entry for a learning path. Use when the user wants to reflect, log thoughts, or write about what they learned.",
      inputSchema: z.object({
        learningPathId: z.string().describe("The ID of the learning path"),
        content: z.string().min(1).max(10000).describe("The journal entry text"),
      }),
      execute: async ({ learningPathId, content }) => {
        try {
          const { learningPath } = await addJournalEntryForUser({ userId, learningPathId, content });
          return { success: true, message: `Journal entry saved to ${learningPath.title}.` };
        } catch (e) {
          return failure("save journal entry", e);
        }
      },
    }),

    createBill: tool({
      description: "Create a new bill or financial obligation. Use when the user mentions a new expense, bill, rent, subscription, or payment they owe. Recurring bills automatically get their next bill created when paid.",
      inputSchema: z.object({
        name: z.string().min(1).max(200).describe("Name of the bill (e.g., 'Apartment Rent')"),
        amount: z.number().positive().max(MAX_AMOUNT).describe("Amount due in dollars"),
        dueDate: z.string().describe("Due date in ISO format (YYYY-MM-DD)"),
        isRecurring: z.boolean().optional().default(false).describe("Whether this bill repeats"),
        frequency: z.enum(["ONE_TIME", "WEEKLY", "MONTHLY", "YEARLY"]).optional().default("ONE_TIME"),
      }),
      execute: async ({ name, amount, dueDate, isRecurring, frequency }) => {
        try {
          const due = parseDate(dueDate);
          if (!due) return { error: "Invalid due date" };

          const bill = await createBillForUser({
            userId,
            name,
            amount,
            dueDate: due,
            isRecurring: isRecurring || false,
            frequency: frequency || "ONE_TIME",
          });
          return { success: true, message: `Bill '${name}' for ${formatMoney(bill.amount)} created.`, billId: bill.id };
        } catch (e) {
          return failure("create bill", e);
        }
      },
    }),

    markBillAsPaid: tool({
      description: "Mark an existing bill as PAID. By default the payment is recorded in the ledger and deducted from the account balance. For a recurring bill, the next bill is created automatically. Use when the user says they paid a bill.",
      inputSchema: z.object({
        billId: z.string().describe("The ID of the bill to mark as paid"),
        createTransaction: z.boolean().optional().default(true).describe("Record the payment in the ledger and deduct it from the balance"),
      }),
      execute: async ({ billId, createTransaction }) => {
        try {
          const { bill, transaction, nextBill } = await markBillPaidForUser({
            userId,
            billId,
            createTransaction: createTransaction ?? true,
          });

          const parts = [`Bill '${bill.title}' marked as PAID.`];
          if (transaction) parts.push(`${formatMoney(bill.amount)} deducted from the balance.`);
          if (nextBill) parts.push(`Next bill created, due ${nextBill.dueDate.toISOString().slice(0, 10)}.`);
          return { success: true, message: parts.join(" ") };
        } catch (e) {
          return failure("mark bill as paid", e);
        }
      },
    }),

    createIncomeEntry: tool({
      description: "Create a new expected income entry (receivable). Use when the user mentions a new client, freelance job, salary, or money owed to them.",
      inputSchema: z.object({
        sourceName: z.string().min(1).max(200).describe("Source of income (e.g., 'Client A - Website')"),
        totalAmount: z.number().positive().max(MAX_AMOUNT).describe("Total expected amount in dollars"),
        dueDate: z.string().describe("Expected payment date in ISO format (YYYY-MM-DD)"),
      }),
      execute: async ({ sourceName, totalAmount, dueDate }) => {
        try {
          const due = parseDate(dueDate);
          if (!due) return { error: "Invalid due date" };

          const income = await createIncomeEntryForUser({
            userId,
            sourceName,
            totalAmount,
            dueDate: due,
          });
          return { success: true, message: `Income entry '${sourceName}' for ${formatMoney(income.totalAmount)} created.`, incomeId: income.id };
        } catch (e) {
          return failure("create income entry", e);
        }
      },
    }),

    logIncomePayment: tool({
      description: "Log a partial or full payment received for an income entry. By default the payment is recorded in the ledger and added to the account balance. Use when the user says they received money from a client or source.",
      inputSchema: z.object({
        incomeId: z.string().describe("The ID of the income entry"),
        amount: z.number().positive().max(MAX_AMOUNT).describe("The amount received in this payment"),
        createTransaction: z.boolean().optional().default(true).describe("Record the payment in the ledger and add it to the balance"),
      }),
      execute: async ({ incomeId, amount, createTransaction }) => {
        try {
          const { income, amountPaid, status } = await logIncomePaymentForUser({
            userId,
            incomeId,
            amount,
            createTransaction: createTransaction ?? true,
          });

          return {
            success: true,
            message: `Logged ${formatMoney(amount)} from ${income.sourceName}. Total paid: ${formatMoney(amountPaid)} of ${formatMoney(income.totalAmount)}. Status: ${status}`,
          };
        } catch (e) {
          return failure("log payment", e);
        }
      },
    }),

    createProject: tool({
      description: "Create a new project. Use when the user mentions starting a new project, initiative, or body of work.",
      inputSchema: z.object({
        title: z.string().min(1).max(200).describe("The project title"),
        description: z.string().max(5000).optional().describe("Optional project description"),
      }),
      execute: async ({ title, description }) => {
        try {
          const project = await db.project.create({
            data: { userId, title, description: description || null },
          });
          return { success: true, message: `Project '${title}' created.`, projectId: project.id };
        } catch (e) {
          return failure("create project", e);
        }
      },
    }),

    createCalendarEvent: tool({
      description: "Create a new calendar event. Use when the user mentions a meeting, appointment, deadline, or scheduled activity.",
      inputSchema: z.object({
        title: z.string().min(1).max(200).describe("Event title"),
        startTime: z.string().describe("Start time in ISO format"),
        endTime: z.string().describe("End time in ISO format"),
        location: z.string().max(200).optional().describe("Event location"),
      }),
      execute: async ({ title, startTime, endTime, location }) => {
        try {
          const start = parseDate(startTime);
          const end = parseDate(endTime);
          if (!start || !end) return { error: "Invalid date" };

          const event = await db.calendarEvent.create({
            data: {
              userId,
              title,
              startTime: start,
              endTime: end,
              location: location || null,
            },
          });
          return { success: true, message: `Calendar event '${title}' created.`, eventId: event.id };
        } catch (e) {
          return failure("create event", e);
        }
      },
    }),
  };
}
