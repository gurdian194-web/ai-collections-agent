import { agingBucket } from "./status";
import { remainingCents, type Invoice } from "./types";
import { monthKey } from "./dates";

export interface AgingTotals {
  current: number;
  "1-30": number;
  "31-60": number;
  "60+": number;
}

export interface DashboardMetrics {
  outstandingCents: number;
  overdueCents: number;
  collectedThisMonthCents: number;
  aging: AgingTotals;
  openInvoices: number;
  callCount: number;
}

export function computeMetrics(invoices: Invoice[], today: string, callCount: number): DashboardMetrics {
  const aging: AgingTotals = { current: 0, "1-30": 0, "31-60": 0, "60+": 0 };
  let outstandingCents = 0;
  let overdueCents = 0;
  let collectedThisMonthCents = 0;
  let openInvoices = 0;

  for (const invoice of invoices) {
    if (invoice.paid_at && monthKey(invoice.paid_at) === monthKey(today)) {
      collectedThisMonthCents += invoice.amount_paid_cents;
    } else if (invoice.amount_paid_cents > 0 && invoice.status === "partial") {
      collectedThisMonthCents += invoice.amount_paid_cents;
    }

    const remaining = remainingCents(invoice);
    if (invoice.status === "draft" || remaining === 0) continue;
    openInvoices += 1;
    outstandingCents += remaining;
    const bucket = agingBucket(invoice, today);
    if (bucket) aging[bucket] += remaining;
    if (bucket && bucket !== "current") overdueCents += remaining;
  }

  return { outstandingCents, overdueCents, collectedThisMonthCents, aging, openInvoices, callCount };
}
