import { daysBetween } from "./dates";
import { remainingCents, type Invoice, type InvoiceStatus } from "./types";

export function deriveStatus(invoice: Invoice, today: string): InvoiceStatus {
  if (invoice.status === "draft") return "draft";
  if (remainingCents(invoice) === 0 || invoice.status === "paid") return "paid";
  if (invoice.status === "disputed") return "disputed";
  if (invoice.status === "promised" && invoice.promise_date && invoice.promise_date >= today) {
    return "promised";
  }
  if (invoice.amount_paid_cents > 0 && remainingCents(invoice) > 0) return "partial";
  const untilDue = daysBetween(today, invoice.due_date);
  if (untilDue < 0) return "overdue";
  if (untilDue <= 3) return "due_soon";
  return invoice.status === "sent" || invoice.status === "due_soon" || invoice.status === "overdue" || invoice.status === "promised"
    ? "sent"
    : invoice.status;
}

export function agingBucket(invoice: Invoice, today: string): "current" | "1-30" | "31-60" | "60+" | null {
  if (invoice.status === "draft" || remainingCents(invoice) === 0) return null;
  const overdueDays = daysBetween(invoice.due_date, today);
  if (overdueDays <= 0) return "current";
  if (overdueDays <= 30) return "1-30";
  if (overdueDays <= 60) return "31-60";
  return "60+";
}
