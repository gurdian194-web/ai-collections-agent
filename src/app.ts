import { id, nowIso, type SqlDb } from "./db";
import { computeMetrics } from "./domain/aging";
import { classifyPrompt, fallbackReminder, fallbackSuggestedResponse, reminderPrompt, reminderSubject, responsePrompt, sanitizeReminder } from "./domain/copy";
import { classifyReplyHeuristic, parseClassification } from "./domain/classify";
import { addDays, todayUtc } from "./domain/dates";
import { nextDueStep, upcomingStep } from "./domain/sequence";
import { deriveStatus } from "./domain/status";
import { remainingCents, type Invoice, type InvoiceStatus, type ReminderStep, type ReplyIntent } from "./domain/types";
import type { EmailProvider } from "./providers/email";
import type { LlmProvider } from "./providers/llm";
import { clip, parseAmountToCents, requiredDate, requiredEmail, safePaymentLink } from "./security";
import { COMPANY, ensureSeeded, resetDemo as resetSeed } from "./seed";
import { SCHEMA } from "./schema";

export interface AppEnv {
  db: SqlDb;
  email: EmailProvider;
  llm: LlmProvider;
}

interface TimelineRow {
  id: string;
  invoice_id: string;
  kind: string;
  title: string;
  body: string;
  created_at: string;
}

interface TaskRow {
  id: string;
  invoice_id: string;
  client_name: string;
  title: string;
  reason: string;
  status: string;
  created_at: string;
}

interface EmailRow {
  id: string;
  invoice_id: string | null;
  to_addr: string;
  subject: string;
  body: string;
  provider: string;
  created_at: string;
}

function asInvoice(row: Record<string, unknown>): Invoice {
  return {
    id: String(row.id),
    number: String(row.number),
    client_name: String(row.client_name),
    client_email: String(row.client_email),
    amount_cents: Number(row.amount_cents),
    amount_paid_cents: Number(row.amount_paid_cents),
    due_date: String(row.due_date),
    job: String(row.job),
    status: String(row.status) as InvoiceStatus,
    payment_link: String(row.payment_link),
    promise_date: row.promise_date ? String(row.promise_date) : null,
    notes: row.notes ? String(row.notes) : null,
    last_reminder_step: row.last_reminder_step ? String(row.last_reminder_step) : null,
    next_action_at: row.next_action_at ? String(row.next_action_at) : null,
    paid_at: row.paid_at ? String(row.paid_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

async function companyName(db: SqlDb): Promise<string> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind("company").first<{ value: string }>();
  return row?.value || COMPANY.name;
}

async function addTimeline(db: SqlDb, invoiceId: string, kind: string, title: string, body: string): Promise<void> {
  await db.prepare(
    "INSERT INTO timeline (id, invoice_id, kind, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(id(), invoiceId, kind, title, body, nowIso()).run();
}

async function sentSteps(db: SqlDb, invoiceId: string): Promise<string[]> {
  const rows = await db.prepare("SELECT step FROM reminders WHERE invoice_id = ?").bind(invoiceId).all<{ step: string }>();
  return rows.results.map((row) => row.step);
}

async function openTask(db: SqlDb, invoice: Invoice, reason: string): Promise<void> {
  const existing = await db.prepare(
    "SELECT id FROM owner_tasks WHERE invoice_id = ? AND status = ?",
  ).bind(invoice.id, "open").first<{ id: string }>();
  if (existing) return;
  await db.prepare(
    "INSERT INTO owner_tasks (id, invoice_id, client_name, title, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(id(), invoice.id, invoice.client_name, `Call ${invoice.client_name}`, reason, "open", nowIso()).run();
  await addTimeline(db, invoice.id, "task", `Call ${invoice.client_name}`, reason);
}

async function refreshInvoice(db: SqlDb, invoice: Invoice, today: string): Promise<Invoice> {
  const status = deriveStatus(invoice, today);
  if (status === invoice.status) return invoice;
  const updated = { ...invoice, status, updated_at: nowIso() };
  await db.prepare("UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?").bind(status, updated.updated_at, invoice.id).run();
  return updated;
}

export async function bootstrap(env: AppEnv): Promise<void> {
  await env.db.exec?.(SCHEMA);
  await ensureSeeded(env.db);
  const today = todayUtc();
  const rows = await env.db.prepare("SELECT * FROM invoices").all<Record<string, unknown>>();
  for (const row of rows.results) {
    await refreshInvoice(env.db, asInvoice(row), today);
  }
  const promised = await env.db.prepare(
    "SELECT * FROM invoices WHERE status = ? AND promise_date IS NOT NULL AND promise_date < ?",
  ).bind("promised", today).all<Record<string, unknown>>();
  for (const row of promised.results) {
    const invoice = asInvoice(row);
    await openTask(env.db, invoice, "Promise date passed without payment.");
  }
}

export async function listDashboard(env: AppEnv) {
  await bootstrap(env);
  const today = todayUtc();
  const invoices = (await env.db.prepare("SELECT * FROM invoices ORDER BY due_date ASC, number ASC").all<Record<string, unknown>>()).results.map(asInvoice);
  const tasks = (await env.db.prepare("SELECT * FROM owner_tasks WHERE status = ? ORDER BY created_at DESC").bind("open").all<TaskRow>()).results;
  const outbox = (await env.db.prepare("SELECT * FROM email_log ORDER BY created_at DESC LIMIT 40").all<EmailRow>()).results;
  const metrics = computeMetrics(invoices, today, tasks.length);
  return {
    company: await companyName(env.db),
    today,
    metrics,
    invoices: invoices.map((invoice) => ({
      ...invoice,
      remaining_cents: remainingCents(invoice),
    })),
    tasks,
    outbox,
    llm: env.llm.name,
    email: env.email.name,
  };
}

export async function getInvoiceDetail(env: AppEnv, invoiceId: string) {
  await bootstrap(env);
  const row = await env.db.prepare("SELECT * FROM invoices WHERE id = ?").bind(invoiceId).first<Record<string, unknown>>();
  if (!row) return null;
  const invoice = asInvoice(row);
  const timeline = (await env.db.prepare("SELECT * FROM timeline WHERE invoice_id = ? ORDER BY created_at ASC").bind(invoiceId).all<TimelineRow>()).results;
  const reminders = (await env.db.prepare("SELECT * FROM reminders WHERE invoice_id = ? ORDER BY sent_at ASC").bind(invoiceId).all<Record<string, unknown>>()).results;
  const replies = (await env.db.prepare("SELECT * FROM replies WHERE invoice_id = ? ORDER BY created_at ASC").bind(invoiceId).all<Record<string, unknown>>()).results;
  return { invoice: { ...invoice, remaining_cents: remainingCents(invoice) }, timeline, reminders, replies };
}

async function nextInvoiceNumber(db: SqlDb): Promise<string> {
  const row = await db.prepare("SELECT number FROM invoices ORDER BY number DESC LIMIT 1").first<{ number: string }>();
  const current = Number((row?.number ?? "CO-2400").replace(/\D/g, "")) || 2400;
  return `CO-${current + 1}`;
}

export async function createInvoice(env: AppEnv, input: Record<string, unknown>) {
  await bootstrap(env);
  const client = clip(input.client, 80);
  const job = clip(input.job, 120);
  if (!client) throw new Error("Enter a client name.");
  if (!job) throw new Error("Enter a job or project.");
  const email = requiredEmail(input.email);
  const due = requiredDate(input.dueDate ?? input.due_date);
  const amountCents = parseAmountToCents(input.amount);
  const number = clip(input.number, 20) || await nextInvoiceNumber(env.db);
  const fallbackLink = `https://pay.cedarandoak.example/inv/${number.toLowerCase()}`;
  const paymentLink = safePaymentLink(input.paymentLink ?? input.payment_link, fallbackLink);
  const status = clip(input.status, 20) === "sent" ? "sent" : "draft";
  const invoiceId = id();
  const created = nowIso();
  await env.db.prepare(
    `INSERT INTO invoices (
      id, number, client_name, client_email, amount_cents, amount_paid_cents, due_date, job, status,
      payment_link, promise_date, notes, last_reminder_step, next_action_at, paid_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(invoiceId, number, client, email, amountCents, 0, due, job, status, paymentLink, null, clip(input.notes, 400) || null, null, due, null, created, created).run();
  await addTimeline(env.db, invoiceId, "created", "Invoice created", `${job} for ${client}.`);
  if (status === "sent") await addTimeline(env.db, invoiceId, "sent", "Invoice sent", `Sent to ${email}.`);
  return getInvoiceDetail(env, invoiceId);
}

export async function importInvoices(env: AppEnv, csv: string) {
  const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error("Paste a CSV with a header row and at least one invoice.");
  const header = lines[0]!.toLowerCase().split(",").map((cell) => cell.trim());
  const idx = (name: string) => header.indexOf(name);
  if (idx("client") < 0 || idx("email") < 0 || idx("amount") < 0 || (idx("due_date") < 0 && idx("due") < 0) || idx("job") < 0) {
    throw new Error("CSV needs client, email, amount, due_date, and job columns.");
  }
  const created = [];
  for (const line of lines.slice(1, 51)) {
    const cells = line.split(",").map((cell) => cell.trim());
    const detail = await createInvoice(env, {
      client: cells[idx("client")],
      email: cells[idx("email")],
      amount: cells[idx("amount")],
      dueDate: cells[idx("due_date")] ?? cells[idx("due")],
      job: cells[idx("job")],
      paymentLink: idx("payment_link") >= 0 ? cells[idx("payment_link")] : "",
      status: "draft",
    });
    created.push(detail?.invoice.number);
  }
  return { imported: created.length, numbers: created };
}

export async function markSent(env: AppEnv, invoiceId: string) {
  await bootstrap(env);
  const detail = await getInvoiceDetail(env, invoiceId);
  if (!detail) throw new Error("Invoice not found.");
  if (detail.invoice.status !== "draft") throw new Error("Only draft invoices can be marked sent.");
  await env.db.prepare("UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?").bind("sent", nowIso(), invoiceId).run();
  await addTimeline(env.db, invoiceId, "sent", "Invoice sent", `Sent to ${detail.invoice.client_email}.`);
  return getInvoiceDetail(env, invoiceId);
}

export async function recordPayment(env: AppEnv, invoiceId: string, amount: unknown) {
  await bootstrap(env);
  const detail = await getInvoiceDetail(env, invoiceId);
  if (!detail) throw new Error("Invoice not found.");
  const add = parseAmountToCents(amount);
  const paid = Math.min(detail.invoice.amount_cents, detail.invoice.amount_paid_cents + add);
  const status: InvoiceStatus = paid >= detail.invoice.amount_cents ? "paid" : "partial";
  const paidAt = status === "paid" ? nowIso() : detail.invoice.paid_at;
  await env.db.prepare(
    "UPDATE invoices SET amount_paid_cents = ?, status = ?, paid_at = ?, updated_at = ? WHERE id = ?",
  ).bind(paid, status, paidAt, nowIso(), invoiceId).run();
  await addTimeline(env.db, invoiceId, "payment", status === "paid" ? "Paid in full" : "Partial payment", `Recorded a payment. Remaining balance updated.`);
  return getInvoiceDetail(env, invoiceId);
}

async function writeReminder(env: AppEnv, invoice: Invoice, step: ReminderStep, today: string): Promise<{ subject: string; body: string; source: string }> {
  const company = await companyName(env.db);
  const fallback = fallbackReminder(invoice, step, company);
  let body = fallback;
  let source = "fallback";
  try {
    const drafted = await env.llm.complete([
      { role: "system", content: "You write calm accounts-receivable emails for a US remodeling contractor. Never threaten the client." },
      { role: "user", content: reminderPrompt(invoice, step, company) },
    ]);
    const cleaned = sanitizeReminder(drafted, fallback);
    if (cleaned !== fallback && env.llm.name === "workers-ai") {
      body = cleaned;
      source = "workers-ai";
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "llm.reminder.fallback", message: error instanceof Error ? error.message : "llm failed" }));
  }
  const subject = reminderSubject(invoice, step);
  await env.email.send({ to: invoice.client_email, subject, text: body });
  await env.db.prepare(
    "INSERT INTO email_log (id, invoice_id, to_addr, subject, body, provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(id(), invoice.id, invoice.client_email, subject, body, env.email.name, nowIso()).run();
  await env.db.prepare(
    "INSERT INTO reminders (id, invoice_id, step, subject, body, llm_source, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(id(), invoice.id, step, subject, body, source, nowIso()).run();
  const next = upcomingStep(invoice, today, [...await sentSteps(env.db, invoice.id)]);
  await env.db.prepare(
    "UPDATE invoices SET last_reminder_step = ?, next_action_at = ?, updated_at = ? WHERE id = ?",
  ).bind(step, next ? addDays(invoice.due_date, next.offsetDays) : null, nowIso(), invoice.id).run();
  await addTimeline(env.db, invoice.id, "reminder", subject, body);
  return { subject, body, source };
}

export async function runReminders(env: AppEnv) {
  await bootstrap(env);
  const today = todayUtc();
  const invoices = (await env.db.prepare("SELECT * FROM invoices").all<Record<string, unknown>>()).results.map(asInvoice);
  const generated: Array<{ number: string; step: string; source: string; subject: string }> = [];

  for (const raw of invoices) {
    const invoice = await refreshInvoice(env.db, raw, today);
    if (invoice.status === "promised" && invoice.promise_date && invoice.promise_date < today) {
      await openTask(env.db, invoice, "Promise date passed without payment.");
    }
    const steps = await sentSteps(env.db, invoice.id);
    const due = nextDueStep(invoice, today, steps);
    if (!due) continue;
    for (const step of [due]) {
      if (step.id === "owner_call") {
        await env.db.prepare(
          "INSERT INTO reminders (id, invoice_id, step, subject, body, llm_source, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ).bind(id(), invoice.id, step.id, reminderSubject(invoice, step.id), `Owner should call ${invoice.client_name}.`, "system", nowIso()).run();
        await openTask(env.db, invoice, "Reminder sequence reached 14 days overdue.");
        generated.push({ number: invoice.number, step: step.id, source: "system", subject: `Call ${invoice.client_name}` });
        continue;
      }
      const written = await writeReminder(env, invoice, step.id, today);
      generated.push({ number: invoice.number, step: step.id, source: written.source, subject: written.subject });
    }
    const remaining = (await sentSteps(env.db, invoice.id));
    const stillDue = nextDueStep(invoice, today, remaining);
    if (stillDue && stillDue.id !== due.id) {
      // Catch up one step per run so the demo stays readable.
    }
  }

  console.log(JSON.stringify({ event: "reminders.run", count: generated.length, today }));
  return { today, generated, count: generated.length };
}

async function classifyWithLlm(env: AppEnv, invoice: Invoice, reply: string, today: string) {
  const fallback = classifyReplyHeuristic(reply, today);
  try {
    const raw = await env.llm.complete([
      { role: "system", content: "You classify contractor invoice replies. Return JSON only." },
      { role: "user", content: classifyPrompt(invoice, reply) },
    ]);
    if (!raw) return { ...fallback, source: "fallback" as const };
    const parsed = parseClassification(raw, fallback, today);
    return { ...parsed, source: env.llm.name === "workers-ai" ? "workers-ai" as const : "fallback" as const };
  } catch {
    return { ...fallback, source: "fallback" as const };
  }
}

async function draftResponse(env: AppEnv, invoice: Invoice, intent: ReplyIntent, reply: string, promiseDate: string | null) {
  const company = await companyName(env.db);
  const fallback = fallbackSuggestedResponse(invoice, intent, promiseDate, company);
  try {
    const drafted = await env.llm.complete([
      { role: "system", content: "You draft short, polite contractor emails. Never threaten the client." },
      { role: "user", content: responsePrompt(invoice, intent, reply, company) },
    ]);
    return sanitizeReminder(drafted, fallback);
  } catch {
    return fallback;
  }
}

export async function handleReply(env: AppEnv, invoiceId: string, body: unknown) {
  await bootstrap(env);
  const reply = clip(body, 2000);
  if (reply.length < 4) throw new Error("Paste the client reply.");
  const detail = await getInvoiceDetail(env, invoiceId);
  if (!detail) throw new Error("Invoice not found.");
  const today = todayUtc();
  const invoice = detail.invoice;
  const classified = await classifyWithLlm(env, invoice, reply, today);
  const suggested = await draftResponse(env, invoice, classified.intent, reply, classified.promiseDate);

  let status: InvoiceStatus = invoice.status;
  let paid = invoice.amount_paid_cents;
  let promiseDate = invoice.promise_date;
  let nextAction = invoice.next_action_at;

  if (classified.intent === "paid") {
    status = "paid";
    paid = invoice.amount_cents;
    nextAction = null;
  } else if (classified.intent === "partial") {
    status = "partial";
    nextAction = addDays(today, 3);
  } else if (classified.intent === "promise_to_pay") {
    status = "promised";
    promiseDate = classified.promiseDate ?? addDays(today, 5);
    nextAction = promiseDate;
    if (promiseDate < today) await openTask(env.db, invoice, "Promise date is already past due.");
  } else if (classified.intent === "dispute") {
    status = "disputed";
    nextAction = today;
    await openTask(env.db, invoice, "Client disputed the invoice.");
  } else if (classified.intent === "request_extension") {
    promiseDate = classified.promiseDate ?? addDays(today, 7);
    nextAction = promiseDate;
    status = invoice.status === "overdue" ? "overdue" : invoice.status;
  } else {
    nextAction = addDays(today, 2);
  }

  await env.db.prepare(
    `UPDATE invoices SET status = ?, amount_paid_cents = ?, promise_date = ?, next_action_at = ?, paid_at = ?, updated_at = ? WHERE id = ?`,
  ).bind(status, paid, promiseDate, nextAction, status === "paid" ? nowIso() : invoice.paid_at, nowIso(), invoiceId).run();

  await env.db.prepare(
    `INSERT INTO replies (id, invoice_id, body, intent, promise_date, summary, suggested_response, llm_source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id(), invoiceId, reply, classified.intent, classified.promiseDate, classified.summary, suggested, classified.source, nowIso()).run();
  await addTimeline(env.db, invoiceId, "reply", `Reply classified as ${classified.intent.replaceAll("_", " ")}`, reply);

  return {
    classification: classified,
    suggestedResponse: suggested,
    detail: await getInvoiceDetail(env, invoiceId),
  };
}

export async function completeTask(env: AppEnv, taskId: string) {
  await bootstrap(env);
  await env.db.prepare("UPDATE owner_tasks SET status = ? WHERE id = ?").bind("done", taskId).run();
  return { ok: true };
}

export async function resetDemo(env: AppEnv) {
  await env.db.exec?.(SCHEMA);
  await resetSeed(env.db);
}

export async function listOutbox(env: AppEnv) {
  await bootstrap(env);
  const messages = (await env.db.prepare("SELECT * FROM email_log ORDER BY created_at DESC LIMIT 80").all<EmailRow>()).results;
  return { messages };
}
