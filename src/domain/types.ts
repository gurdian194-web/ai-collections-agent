export const INVOICE_STATUSES = [
  "draft",
  "sent",
  "due_soon",
  "overdue",
  "promised",
  "partial",
  "paid",
  "disputed",
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const REPLY_INTENTS = [
  "paid",
  "promise_to_pay",
  "partial",
  "dispute",
  "request_extension",
  "question",
] as const;

export type ReplyIntent = (typeof REPLY_INTENTS)[number];

export const REMINDER_STEPS = [
  "pre_due_3",
  "due_date",
  "overdue_3",
  "overdue_7",
  "overdue_14",
  "owner_call",
] as const;

export type ReminderStep = (typeof REMINDER_STEPS)[number];

export interface Invoice {
  id: string;
  number: string;
  client_name: string;
  client_email: string;
  amount_cents: number;
  amount_paid_cents: number;
  due_date: string;
  job: string;
  status: InvoiceStatus;
  payment_link: string;
  promise_date: string | null;
  notes: string | null;
  last_reminder_step: string | null;
  next_action_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export function remainingCents(invoice: Pick<Invoice, "amount_cents" | "amount_paid_cents">): number {
  return Math.max(0, invoice.amount_cents - invoice.amount_paid_cents);
}

export function isInvoiceStatus(value: string): value is InvoiceStatus {
  return (INVOICE_STATUSES as readonly string[]).includes(value);
}

export function isReplyIntent(value: string): value is ReplyIntent {
  return (REPLY_INTENTS as readonly string[]).includes(value);
}
