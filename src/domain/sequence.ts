import { addDays, daysBetween } from "./dates";
import { remainingCents, type Invoice, type ReminderStep } from "./types";

export interface SequenceStep {
  id: ReminderStep;
  offsetDays: number;
  label: string;
}

export const SEQUENCE: SequenceStep[] = [
  { id: "pre_due_3", offsetDays: -3, label: "3 days before due" },
  { id: "due_date", offsetDays: 0, label: "On the due date" },
  { id: "overdue_3", offsetDays: 3, label: "3 days overdue" },
  { id: "overdue_7", offsetDays: 7, label: "7 days overdue" },
  { id: "overdue_14", offsetDays: 14, label: "14 days overdue" },
  { id: "owner_call", offsetDays: 15, label: "Owner call" },
];

const PAUSED: ReadonlySet<string> = new Set(["draft", "paid", "disputed"]);

export function stepDate(dueDate: string, step: SequenceStep): string {
  return addDays(dueDate, step.offsetDays);
}

export function dueSteps(invoice: Invoice, today: string, sentSteps: Iterable<string>): SequenceStep[] {
  if (PAUSED.has(invoice.status) || remainingCents(invoice) === 0) return [];
  if (invoice.status === "promised" && invoice.promise_date && invoice.promise_date > today) return [];
  const sent = new Set(sentSteps);
  return SEQUENCE.filter((step) => today >= stepDate(invoice.due_date, step) && !sent.has(step.id));
}

export function nextDueStep(invoice: Invoice, today: string, sentSteps: Iterable<string>): SequenceStep | null {
  const pending = dueSteps(invoice, today, sentSteps);
  return pending.at(-1) ?? null;
}

export function upcomingStep(invoice: Invoice, today: string, sentSteps: Iterable<string>): SequenceStep | null {
  if (PAUSED.has(invoice.status) || remainingCents(invoice) === 0) return null;
  const sent = new Set(sentSteps);
  return SEQUENCE.find((step) => !sent.has(step.id) && stepDate(invoice.due_date, step) >= today) ?? null;
}

export function daysOverdue(invoice: Invoice, today: string): number {
  return Math.max(0, daysBetween(invoice.due_date, today));
}
