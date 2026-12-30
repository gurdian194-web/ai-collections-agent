import { describe, expect, it } from "vitest";
import { computeMetrics } from "../src/domain/aging";
import { agingBucket, deriveStatus } from "../src/domain/status";
import type { Invoice } from "../src/domain/types";

function invoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: "inv",
    number: "CO-1",
    client_name: "Client",
    client_email: "client@example.com",
    amount_cents: 100000,
    amount_paid_cents: 0,
    due_date: "2026-12-30",
    job: "Job",
    status: "sent",
    payment_link: "https://pay.example.com/inv",
    promise_date: null,
    notes: null,
    last_reminder_step: null,
    next_action_at: null,
    paid_at: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("status and aging", () => {
  it("marks invoices due within three days as due soon", () => {
    expect(deriveStatus(invoice({ due_date: "2027-01-02", status: "sent" }), "2026-12-30")).toBe("due_soon");
  });

  it("marks unpaid invoices past due as overdue", () => {
    expect(deriveStatus(invoice({ due_date: "2026-12-20", status: "sent" }), "2026-12-30")).toBe("overdue");
  });

  it("places remaining balances into AR aging buckets", () => {
    expect(agingBucket(invoice({ due_date: "2027-01-04" }), "2026-12-30")).toBe("current");
    expect(agingBucket(invoice({ due_date: "2026-12-10" }), "2026-12-30")).toBe("1-30");
    expect(agingBucket(invoice({ due_date: "2026-11-15" }), "2026-12-30")).toBe("31-60");
    expect(agingBucket(invoice({ due_date: "2026-10-01" }), "2026-12-30")).toBe("60+");
  });

  it("totals outstanding, overdue, and collected this month", () => {
    const metrics = computeMetrics([
      invoice({ id: "a", due_date: "2027-01-10", amount_cents: 200000, status: "sent" }),
      invoice({ id: "b", due_date: "2026-12-01", amount_cents: 150000, status: "overdue" }),
      invoice({ id: "c", due_date: "2026-12-01", amount_cents: 320000, amount_paid_cents: 320000, status: "paid", paid_at: "2026-12-18T00:00:00.000Z" }),
    ], "2026-12-30", 2);
    expect(metrics.outstandingCents).toBe(350000);
    expect(metrics.overdueCents).toBe(150000);
    expect(metrics.collectedThisMonthCents).toBe(320000);
    expect(metrics.aging.current).toBe(200000);
    expect(metrics.aging["1-30"]).toBe(150000);
    expect(metrics.callCount).toBe(2);
  });
});
