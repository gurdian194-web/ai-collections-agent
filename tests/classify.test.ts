import { describe, expect, it } from "vitest";
import { classifyReplyHeuristic, parseClassification } from "../src/domain/classify";
import { fallbackReminder, sanitizeReminder } from "../src/domain/copy";
import type { Invoice } from "../src/domain/types";

const invoice: Invoice = {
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
  last_reminder_step: null,
  next_action_at: null,
  paid_at: null,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-01T00:00:00.000Z",
};

describe("reply classification", () => {
  it("detects paid, promise, dispute, and question intents", () => {
    expect(classifyReplyHeuristic("We already paid this invoice yesterday by ACH.", "2026-12-30").intent).toBe("paid");
    expect(classifyReplyHeuristic("Sorry for the delay. I will pay the remaining balance on Friday.", "2026-12-30").intent).toBe("promise_to_pay");
    expect(classifyReplyHeuristic("This amount is wrong. We never signed that change order.", "2026-12-30").intent).toBe("dispute");
    expect(classifyReplyHeuristic("Can you send another copy of the invoice?", "2026-12-30").intent).toBe("question");
  });

  it("reads a promise date from a Friday reply", () => {
    const result = classifyReplyHeuristic("I will pay on Friday.", "2026-12-30");
    expect(result.intent).toBe("promise_to_pay");
    expect(result.promiseDate).toBe("2027-01-01");
  });

  it("falls back when the model returns invalid JSON", () => {
    const fallback = classifyReplyHeuristic("Can you send a receipt?", "2026-12-30");
    expect(parseClassification("not json", fallback, "2026-12-30")).toEqual(fallback);
    expect(parseClassification('{"intent":"paid","promiseDate":null,"summary":"Paid"}', fallback, "2026-12-30").intent).toBe("paid");
  });
});

describe("reminder copy", () => {
  it("writes a polite fallback that includes the payment link", () => {
    const body = fallbackReminder(invoice, "overdue_3", "Cedar & Oak Remodeling");
    expect(body).toContain("Marisol");
    expect(body).toContain("Water heater swap");
    expect(body).toContain(invoice.payment_link);
    expect(body.toLowerCase()).not.toContain("lawyer");
  });

  it("rejects threatening model output", () => {
    const fallback = fallbackReminder(invoice, "overdue_14", "Cedar & Oak Remodeling");
    expect(sanitizeReminder("Pay now or we will start legal action and a lien.", fallback)).toBe(fallback);
  });
});
