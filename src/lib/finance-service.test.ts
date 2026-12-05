import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  createBillForUser,
  createIncomeEntryForUser,
  logIncomePaymentForUser,
  markBillPaidForUser,
  nextDueDate,
  recordTransactionForUser,
} from "@/lib/finance-service";
import { createUser, hasTestDatabase, resetDatabase } from "@/test/db";

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const day = (date: Date | null) => date?.toISOString().slice(0, 10);

describe("nextDueDate", () => {
  it("adds a week", () => {
    expect(day(nextDueDate(utc("2026-12-29"), "WEEKLY"))).toBe("2027-01-05");
  });

  it("keeps the day of month", () => {
    expect(day(nextDueDate(utc("2026-03-15"), "MONTHLY"))).toBe("2026-04-15");
  });

  it("clamps to the end of a shorter month", () => {
    expect(day(nextDueDate(utc("2027-01-31"), "MONTHLY"))).toBe("2027-02-28");
    expect(day(nextDueDate(utc("2028-01-31"), "MONTHLY"))).toBe("2028-02-29");
  });

  it("rolls over the year for December", () => {
    expect(day(nextDueDate(utc("2026-12-10"), "MONTHLY"))).toBe("2027-01-10");
  });

  it("handles Feb 29 for yearly bills", () => {
    expect(day(nextDueDate(utc("2028-02-29"), "YEARLY"))).toBe("2029-02-28");
  });

  it("returns null for one-time bills", () => {
    expect(nextDueDate(utc("2026-12-10"), "ONE_TIME")).toBeNull();
  });
});

describe.skipIf(!hasTestDatabase)("finance service (database)", () => {
  const userId = "user-1";

  beforeEach(async () => {
    await resetDatabase();
    await createUser(userId);
  });

  async function balance() {
    const account = await db.account.findFirst({ where: { userId } });
    return account ? account.balance.toFixed(2) : null;
  }

  it("deducts a paid bill from the balance and links the transaction", async () => {
    await recordTransactionForUser({ userId, amount: 1000, description: "Salary" });
    const bill = await createBillForUser({
      userId, name: "Internet", amount: 49.99, dueDate: utc("2026-12-20"), isRecurring: false, frequency: "ONE_TIME",
    });

    const { transaction, nextBill } = await markBillPaidForUser({ userId, billId: bill.id, createTransaction: true });

    expect(await balance()).toBe("950.01");
    expect(transaction?.amount.toFixed(2)).toBe("-49.99");
    expect(nextBill).toBeNull();
    const saved = await db.bill.findUniqueOrThrow({ where: { id: bill.id } });
    expect(saved.status).toBe("PAID");
    expect(saved.transactionId).toBe(transaction?.id);
  });

  it("leaves the balance alone when the payment isn't recorded", async () => {
    await recordTransactionForUser({ userId, amount: 100, description: "Start" });
    const bill = await createBillForUser({
      userId, name: "Gym", amount: 30, dueDate: utc("2026-12-20"), isRecurring: false, frequency: "ONE_TIME",
    });

    const { transaction } = await markBillPaidForUser({ userId, billId: bill.id, createTransaction: false });

    expect(transaction).toBeNull();
    expect(await balance()).toBe("100.00");
  });

  it("creates the next bill when a recurring bill is paid", async () => {
    const bill = await createBillForUser({
      userId, name: "Rent", amount: 1500, dueDate: utc("2027-01-31"), isRecurring: true, frequency: "MONTHLY",
    });

    const { nextBill } = await markBillPaidForUser({ userId, billId: bill.id, createTransaction: false });

    expect(nextBill).not.toBeNull();
    expect(nextBill?.status).toBe("UNPAID");
    expect(nextBill?.amount.toFixed(2)).toBe("1500.00");
    expect(day(nextBill!.dueDate)).toBe("2027-02-28");
    expect(nextBill?.previousBillId).toBe(bill.id);
  });

  it("refuses to pay a bill twice", async () => {
    const bill = await createBillForUser({
      userId, name: "Rent", amount: 1500, dueDate: utc("2027-01-01"), isRecurring: true, frequency: "MONTHLY",
    });
    await markBillPaidForUser({ userId, billId: bill.id, createTransaction: true });

    await expect(markBillPaidForUser({ userId, billId: bill.id, createTransaction: true }))
      .rejects.toThrow(/already paid/);
    expect(await db.transaction.count()).toBe(1);
    expect(await db.bill.count()).toBe(2);
    expect(await balance()).toBe("-1500.00");
  });

  it("refuses to pay another user's bill", async () => {
    await createUser("user-2");
    const bill = await createBillForUser({
      userId: "user-2", name: "Theirs", amount: 10, dueDate: utc("2027-01-01"), isRecurring: false, frequency: "ONE_TIME",
    });

    await expect(markBillPaidForUser({ userId, billId: bill.id, createTransaction: true }))
      .rejects.toThrow(/not found or access denied/);
    expect((await db.bill.findUniqueOrThrow({ where: { id: bill.id } })).status).toBe("UNPAID");
  });

  it("tracks partial income payments exactly and adds them to the balance", async () => {
    const income = await createIncomeEntryForUser({
      userId, sourceName: "Client A", totalAmount: 0.3, dueDate: utc("2027-01-01"),
    });

    const first = await logIncomePaymentForUser({ userId, incomeId: income.id, amount: 0.1 });
    expect(first.status).toBe("PARTIAL");

    // 0.1 + 0.2 is 0.30000000000000004 as a float; it must count as fully paid.
    const second = await logIncomePaymentForUser({ userId, incomeId: income.id, amount: 0.2 });
    expect(second.status).toBe("PAID");
    expect(second.amountPaid.toFixed(2)).toBe("0.30");
    expect(await balance()).toBe("0.30");
    expect(await db.transaction.count({ where: { incomeEntryId: income.id } })).toBe(2);
  });

  it("rejects a payment larger than what is still owed", async () => {
    const income = await createIncomeEntryForUser({
      userId, sourceName: "Client B", totalAmount: 100, dueDate: utc("2027-01-01"),
    });
    await logIncomePaymentForUser({ userId, incomeId: income.id, amount: 60 });

    await expect(logIncomePaymentForUser({ userId, incomeId: income.id, amount: 50 }))
      .rejects.toThrow(/remaining \$40\.00/);
    const saved = await db.incomeEntry.findUniqueOrThrow({ where: { id: income.id } });
    expect(saved.amountPaid.toFixed(2)).toBe("60.00");
    expect(await balance()).toBe("60.00");
  });
});
