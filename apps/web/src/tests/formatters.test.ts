import { describe, it, expect } from "vitest";
import { formatMoney } from "../lib/api";

describe("HospitAI Web Formatters", () => {
  it("formats multi-currency amounts accurately", () => {
    expect(formatMoney(45210.5, "USD")).toBe("USD 45,210.50");
    expect(formatMoney("1200", "ZiG")).toBe("ZiG 1,200.00");
  });
});
