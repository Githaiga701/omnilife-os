import { Prisma } from "@prisma/client";

/**
 * Money is stored as DECIMAL(14,2). Do arithmetic that is written back to the
 * database with `Money` (decimal.js); convert to a number only for display or
 * for JSON sent to the AI/client.
 */
export type Money = Prisma.Decimal;
export type MoneyInput = Prisma.Decimal | number | string;

export function toMoney(value: MoneyInput): Money {
  return new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function moneyToNumber(value: MoneyInput | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return toMoney(value).toNumber();
}

/** Sum money values exactly, returning a number for display. */
export function sumMoney<T>(items: readonly T[], pick: (item: T) => MoneyInput): number {
  return items.reduce((total, item) => total.plus(toMoney(pick(item))), toMoney(0)).toNumber();
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Formats for display, e.g. "$1,234.50" or "-$3.00". */
export function formatMoney(value: MoneyInput | null | undefined): string {
  return usd.format(toMoney(value ?? 0).toNumber());
}
