import { formatLongDate, formatUsd } from "./dates";
import { remainingCents, type Invoice, type ReminderStep, type ReplyIntent } from "./types";

const THREAT_RE = /\b(sue|lawsuit|collections agency|legal action|lien|garnish|police|arrest|ruin your credit)\b/i;

export function reminderSubject(invoice: Invoice, step: ReminderStep): string {
  const labels: Record<ReminderStep, string> = {
    pre_due_3: `Upcoming invoice ${invoice.number}`,
    due_date: `Invoice ${invoice.number} is due today`,
    overdue_3: `Friendly reminder: invoice ${invoice.number}`,
    overdue_7: `Following up on invoice ${invoice.number}`,
    overdue_14: `Invoice ${invoice.number} still open`,
    owner_call: `Owner follow-up for invoice ${invoice.number}`,
  };
  return labels[step];
}

export function fallbackReminder(invoice: Invoice, step: ReminderStep, company: string): string {
  const amount = formatUsd(remainingCents(invoice));
  const due = formatLongDate(invoice.due_date);
  const first = invoice.client_name.split(" ")[0] ?? invoice.client_name;
  const pay = invoice.payment_link;
  const job = invoice.job;

  const openings: Record<ReminderStep, string> = {
    pre_due_3: `Hi ${first}, a quick note that invoice ${invoice.number} for the ${job} is due on ${due}.`,
    due_date: `Hi ${first}, invoice ${invoice.number} for the ${job} is due today (${due}).`,
    overdue_3: `Hi ${first}, I wanted to check in on invoice ${invoice.number} for the ${job}, which was due on ${due}.`,
    overdue_7: `Hi ${first}, following up on invoice ${invoice.number} for the ${job}. The balance is still open after the ${due} due date.`,
    overdue_14: `Hi ${first}, invoice ${invoice.number} for the ${job} is still open. I would like to help close this out.`,
    owner_call: `Hi ${first}, I will give you a call about invoice ${invoice.number} for the ${job} so we can sort out the remaining balance together.`,
  };

  return [
    openings[step],
    `The remaining balance is ${amount}.`,
    `You can pay here: ${pay}`,
    `If you already sent payment, or if something on the invoice looks off, just reply and I will take care of it.`,
    `Thank you,\n${company}`,
  ].join("\n\n");
}

export function sanitizeReminder(text: string, fallback: string): string {
  const cleaned = text.replace(/^["']|["']$/g, "").trim();
  if (cleaned.length < 40 || THREAT_RE.test(cleaned)) return fallback;
  return cleaned.slice(0, 1200);
}

export function fallbackSuggestedResponse(invoice: Invoice, intent: ReplyIntent, promiseDate: string | null, company: string): string {
  const first = invoice.client_name.split(" ")[0] ?? invoice.client_name;
  const amount = formatUsd(remainingCents(invoice));
  switch (intent) {
    case "paid":
      return `Hi ${first}, thank you for letting me know. I will watch for the payment on invoice ${invoice.number} and confirm once it posts.\n\nThank you,\n${company}`;
    case "promise_to_pay":
      return `Hi ${first}, thank you. I noted that you plan to pay the ${amount} balance${promiseDate ? ` on ${formatLongDate(promiseDate)}` : ""}. The payment link is ${invoice.payment_link} if that is easier.\n\nThank you,\n${company}`;
    case "partial":
      return `Hi ${first}, thank you for the partial payment on invoice ${invoice.number}. I will update the balance and send a short note with what remains.\n\nThank you,\n${company}`;
    case "dispute":
      return `Hi ${first}, thank you for flagging this. I paused reminders on invoice ${invoice.number} and will call you to review the ${invoice.job} charges together.\n\nThank you,\n${company}`;
    case "request_extension":
      return `Hi ${first}, thanks for the note. I can look at a short extension on invoice ${invoice.number}${promiseDate ? ` through ${formatLongDate(promiseDate)}` : ""}. I will confirm the new date in writing.\n\nThank you,\n${company}`;
    default:
      return `Hi ${first}, thanks for writing about invoice ${invoice.number}. Happy to send another copy or answer any question about the ${invoice.job}.\n\nThank you,\n${company}`;
  }
}

export function reminderPrompt(invoice: Invoice, step: ReminderStep, company: string): string {
  return [
    `Write a short payment reminder email body only, no subject line.`,
    `Company: ${company}. Client: ${invoice.client_name}. Job: ${invoice.job}.`,
    `Invoice ${invoice.number}. Remaining balance ${formatUsd(remainingCents(invoice))}. Due date ${invoice.due_date}.`,
    `Payment link: ${invoice.payment_link}. Sequence step: ${step}.`,
    `Tone: calm, professional, and a little firmer as the sequence advances. Never threaten, never mention lawyers, collections agencies, liens, or credit damage.`,
    `Keep it under 120 words. Include the payment link. Sign off with the company name.`,
  ].join(" ");
}

export function classifyPrompt(invoice: Invoice, reply: string): string {
  return [
    `Classify this client reply about invoice ${invoice.number} for ${invoice.job}.`,
    `Return JSON only with keys intent, promiseDate, summary.`,
    `intent must be one of: paid, promise_to_pay, partial, dispute, request_extension, question.`,
    `promiseDate is YYYY-MM-DD or null.`,
    `Reply: ${reply}`,
  ].join(" ");
}

export function responsePrompt(invoice: Invoice, intent: ReplyIntent, reply: string, company: string): string {
  return [
    `Draft a short, polite email reply from ${company} to ${invoice.client_name}.`,
    `Invoice ${invoice.number} for ${invoice.job}. Remaining ${formatUsd(remainingCents(invoice))}.`,
    `Classified intent: ${intent}. Client wrote: ${reply}`,
    `Never threaten. Keep it under 90 words. Include the payment link ${invoice.payment_link} when money is still owed.`,
  ].join(" ");
}
