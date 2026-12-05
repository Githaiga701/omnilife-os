import type { BillFrequency } from "@prisma/client";
import { db, type DbClient } from "@/lib/db";
import { PRIMARY_ACCOUNT_NAME } from "@/lib/accounts";
import { formatMoney, toMoney, type MoneyInput } from "@/lib/money";

type CreateBillInput = {
  userId: string;
  name: string;
  amount: MoneyInput;
  dueDate: Date;
  isRecurring: boolean;
  frequency: BillFrequency;
};

type CreateIncomeInput = {
  userId: string;
  sourceName: string;
  totalAmount: MoneyInput;
  dueDate: Date;
};

type MarkBillPaidInput = {
  userId: string;
  billId: string;
  /** Record the payment in the ledger and take it off the account balance. */
  createTransaction: boolean;
};

type LogIncomePaymentInput = {
  userId: string;
  incomeId: string;
  amount: MoneyInput;
  /** Record the payment in the ledger and add it to the account balance. */
  createTransaction?: boolean;
};

type RecordTransactionInput = {
  userId: string;
  /** Positive for money in, negative for money out. */
  amount: MoneyInput;
  description: string;
  category?: string | null;
  isPending?: boolean;
  incomeEntryId?: string;
};

export class FinanceError extends Error {}

/** Returns the date one billing period after `date`, keeping the day of month where possible. */
export function nextDueDate(date: Date, frequency: BillFrequency): Date | null {
  const next = new Date(date.getTime());
  switch (frequency) {
    case "WEEKLY":
      next.setUTCDate(next.getUTCDate() + 7);
      return next;
    case "MONTHLY":
      return addUtcMonths(date, 1);
    case "YEARLY":
      return addUtcMonths(date, 12);
    case "ONE_TIME":
      return null;
  }
}

/** Adds months, clamping to the last day of the target month (Jan 31 + 1 month = Feb 28/29). */
function addUtcMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = date.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDayOfMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDayOfMonth));
  return result;
}

async function ensurePrimaryAccountIn(tx: DbClient, userId: string) {
  const existing = await tx.account.findFirst({
    where: { userId, name: PRIMARY_ACCOUNT_NAME },
  });
  if (existing) return existing;
  return tx.account.create({
    data: { userId, name: PRIMARY_ACCOUNT_NAME, type: "CHECKING", balance: 0 },
  });
}

/** Creates a ledger transaction on the primary account and applies it to the balance. */
async function recordTransactionIn(tx: DbClient, input: RecordTransactionInput) {
  const amount = toMoney(input.amount);
  const account = await ensurePrimaryAccountIn(tx, input.userId);

  const transaction = await tx.transaction.create({
    data: {
      accountId: account.id,
      userId: input.userId,
      amount,
      description: input.description,
      category: input.category ?? "General",
      isPending: input.isPending ?? false,
      incomeEntryId: input.incomeEntryId,
    },
  });

  await tx.account.update({
    where: { id: account.id },
    data: { balance: { increment: amount } },
  });

  return transaction;
}

export async function recordTransactionForUser(input: RecordTransactionInput) {
  return db.$transaction((tx) => recordTransactionIn(tx, input));
}

export async function createBillForUser(input: CreateBillInput) {
  const isRecurring = input.isRecurring && input.frequency !== "ONE_TIME";
  return db.bill.create({
    data: {
      userId: input.userId,
      title: input.name,
      amount: toMoney(input.amount),
      dueDate: input.dueDate,
      isRecurring,
      frequency: isRecurring ? input.frequency : "ONE_TIME",
      status: "UNPAID",
    },
  });
}

export async function createIncomeEntryForUser(input: CreateIncomeInput) {
  return db.incomeEntry.create({
    data: {
      userId: input.userId,
      sourceName: input.sourceName,
      totalAmount: toMoney(input.totalAmount),
      dueDate: input.dueDate,
      status: "PENDING",
      amountPaid: 0,
    },
  });
}

/**
 * Marks a bill paid. Optionally records the payment in the ledger (reducing the
 * account balance). For a recurring bill, creates the next one.
 */
export async function markBillPaidForUser(input: MarkBillPaidInput) {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findUnique({ where: { id: input.billId } });
    if (!bill || bill.userId !== input.userId) {
      throw new FinanceError("Bill not found or access denied");
    }

    // Conditional update so two concurrent requests cannot both pay the bill.
    const { count } = await tx.bill.updateMany({
      where: { id: bill.id, status: { not: "PAID" } },
      data: { status: "PAID" },
    });
    if (count === 0) {
      throw new FinanceError(`"${bill.title}" is already paid`);
    }

    let transaction = null;
    if (input.createTransaction) {
      transaction = await recordTransactionIn(tx, {
        userId: input.userId,
        amount: toMoney(bill.amount).negated(),
        description: `Paid: ${bill.title}`,
        category: "Bills",
      });
      await tx.bill.update({
        where: { id: bill.id },
        data: { transactionId: transaction.id },
      });
    }

    let nextBill = null;
    const nextDue = bill.isRecurring ? nextDueDate(bill.dueDate, bill.frequency) : null;
    if (nextDue) {
      nextBill = await tx.bill.create({
        data: {
          userId: bill.userId,
          title: bill.title,
          amount: bill.amount,
          dueDate: nextDue,
          isRecurring: true,
          frequency: bill.frequency,
          status: "UNPAID",
          previousBillId: bill.id,
        },
      });
    }

    return { bill, transaction, nextBill };
  });
}

/**
 * Records money received against an expected income entry. Supports partial
 * payments; optionally records the payment in the ledger (increasing the
 * account balance).
 */
export async function logIncomePaymentForUser(input: LogIncomePaymentInput) {
  const amount = toMoney(input.amount);
  if (amount.lte(0)) {
    throw new FinanceError("Payment amount must be positive");
  }

  return db.$transaction(async (tx) => {
    const income = await tx.incomeEntry.findUnique({ where: { id: input.incomeId } });
    if (!income || income.userId !== input.userId) {
      throw new FinanceError("Income entry not found or access denied");
    }

    const totalAmount = toMoney(income.totalAmount);
    const amountPaid = toMoney(income.amountPaid).plus(amount);
    if (amountPaid.gt(totalAmount)) {
      const remaining = totalAmount.minus(toMoney(income.amountPaid));
      throw new FinanceError(
        `Payment exceeds the remaining ${formatMoney(remaining)} for "${income.sourceName}"`,
      );
    }

    const status = amountPaid.gte(totalAmount) ? "PAID" : "PARTIAL";

    // Only apply if nobody else logged a payment since we read the row.
    const { count } = await tx.incomeEntry.updateMany({
      where: { id: income.id, amountPaid: income.amountPaid },
      data: { amountPaid, status },
    });
    if (count === 0) {
      throw new FinanceError("This income entry changed while saving. Please try again.");
    }

    let transaction = null;
    if (input.createTransaction ?? true) {
      transaction = await recordTransactionIn(tx, {
        userId: input.userId,
        amount,
        description: `Received: ${income.sourceName}`,
        category: "Income",
        incomeEntryId: income.id,
      });
    }

    return { income, amountPaid, status, transaction };
  });
}
