import { describe, expect, it } from "vitest";
import { dueSteps, nextDueStep } from "../src/domain/sequence";
import type { Invoice } from "../src/domain/types";

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-1",
    number: "CO-2408",
    client_name: "Marisol Vega",
    client_email: "marisol.vega@example.com",
    amount_cents: 289000,
    amount_paid_cents: 0,
    due_date: "2026-12-27",
    job: "Water heater swap",
    status: "overdue",
    payment_link: "https://pay.cedarandoak.example/inv/co-2408",
    promise_date: null,
    notes: null,
    last_reminder_step: "due_date",
    next_action_at: null,
    paid_at: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("reminder sequence", () => {
  it("selects the 3-day overdue step after earlier reminders", () => {
    const due = dueSteps(invoice(), "2026-12-30", ["pre_due_3", "due_date"]);
    expect(due.map((step) => step.id)).toEqual(["overdue_3"]);
    expect(nextDueStep(invoice(), "2026-12-30", ["pre_due_3", "due_date"])?.id).toBe("overdue_3");
  });

  it("sends the pre-due reminder three days before the due date", () => {
    const upcoming = invoice({ due_date: "2027-01-02", status: "due_soon" });
    expect(nextDueStep(upcoming, "2026-12-30", [])?.id).toBe("pre_due_3");
  });

  it("pauses reminders while a promise date is still in the future", () => {
    const promised = invoice({ status: "promised", promise_date: "2027-01-03", due_date: "2026-12-25" });
    expect(dueSteps(promised, "2026-12-30", ["pre_due_3"])).toEqual([]);
  });

  it("flags an owner call after the 14-day reminder", () => {
    const late = invoice({ due_date: "2026-12-15" });
    expect(nextDueStep(late, "2026-12-30", ["pre_due_3", "due_date", "overdue_3", "overdue_7", "overdue_14"])?.id).toBe("owner_call");
  });

  it("does not remind paid, draft, or disputed invoices", () => {
    expect(dueSteps(invoice({ status: "paid", amount_paid_cents: 289000 }), "2026-12-30", [])).toEqual([]);
    expect(dueSteps(invoice({ status: "draft" }), "2026-12-30", [])).toEqual([]);
    expect(dueSteps(invoice({ status: "disputed" }), "2026-12-30", [])).toEqual([]);
  });
});
