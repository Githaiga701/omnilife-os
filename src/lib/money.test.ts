import { describe, expect, it } from "vitest";
import { formatMoney, moneyToNumber, sumMoney, toMoney } from "@/lib/money";

describe("money helpers", () => {
  it("rounds to cents, half up", () => {
    expect(toMoney(1.005).toFixed(2)).toBe("1.01");
    expect(toMoney("2.344").toFixed(2)).toBe("2.34");
  });

  it("sums without floating-point drift", () => {
    expect(sumMoney([0.1, 0.2], (v) => v)).toBe(0.3);
  });

  it("formats dollars", () => {
    expect(formatMoney(1234.5)).toBe("$1,234.50");
    expect(formatMoney(-1349.9)).toBe("-$1,349.90");
    expect(formatMoney(null)).toBe("$0.00");
  });

  it("converts to numbers", () => {
    expect(moneyToNumber(toMoney("19.99"))).toBe(19.99);
    expect(moneyToNumber(undefined)).toBe(0);
  });
});
