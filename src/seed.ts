import { id, nowIso, type SqlDb } from "./db";
import { addDays, todayUtc } from "./domain/dates";
import type { InvoiceStatus } from "./domain/types";

export const COMPANY = {
  name: "Cedar & Oak Remodeling",
  owner: "Maya Chen",
  city: "Denver, CO",
  from: "Cedar & Oak Collections <collections@cedarandoak.example>",
};

interface SeedInvoice {
  number: string;
  client: string;
  email: string;
  amount: number;
  paid?: number;
  dueOffset: number;
  job: string;
  status: InvoiceStatus;
  promiseOffset?: number;
  notes?: string;
  paidThisMonth?: boolean;
  sentSteps?: string[];
}

const SEED: SeedInvoice[] = [
  { number: "CO-2412", client: "Hannah Brooks", email: "hannah.brooks@example.com", amount: 8400, dueOffset: 21, job: "Primary bath remodel", status: "draft", notes: "Waiting on the final punch-list before sending." },
  { number: "CO-2411", client: "Luis Ortega", email: "luis.ortega@example.com", amount: 2150, dueOffset: 12, job: "Kitchen backsplash", status: "sent", sentSteps: [] },
  { number: "CO-2410", client: "Priya Shah", email: "priya.shah@example.com", amount: 3680, dueOffset: 3, job: "Deck board replacement", status: "due_soon" },
  { number: "CO-2409", client: "Owen Blake", email: "owen.blake@example.com", amount: 1240, dueOffset: 0, job: "Garage door trim", status: "due_soon", sentSteps: ["pre_due_3"] },
  { number: "CO-2408", client: "Marisol Vega", email: "marisol.vega@example.com", amount: 2890, dueOffset: -3, job: "Water heater swap", status: "overdue", sentSteps: ["pre_due_3", "due_date"] },
  { number: "CO-2407", client: "Chris Nguyen", email: "chris.nguyen@example.com", amount: 4520, dueOffset: -7, job: "Roof flashing repair", status: "overdue", sentSteps: ["pre_due_3", "due_date", "overdue_3"] },
  { number: "CO-2406", client: "Elena Ruiz", email: "elena.ruiz@example.com", amount: 9750, dueOffset: -14, job: "Basement egress window", status: "overdue", sentSteps: ["pre_due_3", "due_date", "overdue_3", "overdue_7"] },
  { number: "CO-2405", client: "David Kim", email: "david.kim@example.com", amount: 6200, dueOffset: -38, job: "Whole-house interior paint", status: "overdue", sentSteps: ["pre_due_3", "due_date", "overdue_3", "overdue_7", "overdue_14", "owner_call"] },
  { number: "CO-2404", client: "Amelia Grant", email: "amelia.grant@example.com", amount: 5100, dueOffset: -72, job: "Cedar fence rebuild", status: "overdue", sentSteps: ["pre_due_3", "due_date", "overdue_3", "overdue_7", "overdue_14", "owner_call"] },
  { number: "CO-2403", client: "Noah Patel", email: "noah.patel@example.com", amount: 7450, dueOffset: -5, job: "Mudroom built-ins", status: "promised", promiseOffset: 4, sentSteps: ["pre_due_3", "due_date", "overdue_3"] },
  { number: "CO-2402", client: "Sofia Alvarez", email: "sofia.alvarez@example.com", amount: 12800, paid: 6400, dueOffset: -9, job: "Kitchen island and lighting", status: "partial", sentSteps: ["pre_due_3", "due_date", "overdue_3"] },
  { number: "CO-2401", client: "James Whitaker", email: "james.whitaker@example.com", amount: 3200, paid: 3200, dueOffset: -11, job: "Powder room refresh", status: "paid", paidThisMonth: true, sentSteps: ["pre_due_3", "due_date"] },
  { number: "CO-2398", client: "Rebecca Lang", email: "rebecca.lang@example.com", amount: 1860, dueOffset: -6, job: "Drywall change order", status: "disputed", notes: "Client says the change order was never signed.", sentSteps: ["pre_due_3", "due_date"] },
];

function paymentLink(number: string): string {
  return `https://pay.cedarandoak.example/inv/${number.toLowerCase()}`;
}

async function insertTimeline(db: SqlDb, invoiceId: string, kind: string, title: string, body: string, createdAt: string): Promise<void> {
  await db.prepare(
    "INSERT INTO timeline (id, invoice_id, kind, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(id(), invoiceId, kind, title, body, createdAt).run();
}

export async function ensureSeeded(db: SqlDb, today = todayUtc()): Promise<void> {
  const existing = await db.prepare("SELECT COUNT(*) AS count FROM invoices").first<{ count: number }>();
  if ((existing?.count ?? 0) > 0) return;
  await seedDemo(db, today);
}

export async function resetDemo(db: SqlDb, today = todayUtc()): Promise<void> {
  await db.prepare("DELETE FROM email_log").run();
  await db.prepare("DELETE FROM owner_tasks").run();
  await db.prepare("DELETE FROM replies").run();
  await db.prepare("DELETE FROM reminders").run();
  await db.prepare("DELETE FROM timeline").run();
  await db.prepare("DELETE FROM invoices").run();
  await db.prepare("DELETE FROM settings").run();
  await seedDemo(db, today);
}

export async function seedDemo(db: SqlDb, today = todayUtc()): Promise<void> {
  const created = nowIso();
  await db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").bind("company", COMPANY.name).run();
  await db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").bind("owner", COMPANY.owner).run();
  await db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").bind("seeded_on", today).run();

  for (const row of SEED) {
    const invoiceId = id();
    const due = addDays(today, row.dueOffset);
    const paidCents = Math.round((row.paid ?? 0) * 100);
    const amountCents = Math.round(row.amount * 100);
    const promiseDate = row.promiseOffset !== undefined ? addDays(today, row.promiseOffset) : null;
    const paidAt = row.status === "paid" ? `${today}T15:00:00.000Z` : null;
    await db.prepare(
      `INSERT INTO invoices (
        id, number, client_name, client_email, amount_cents, amount_paid_cents, due_date, job, status,
        payment_link, promise_date, notes, last_reminder_step, next_action_at, paid_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      invoiceId,
      row.number,
      row.client,
      row.email,
      amountCents,
      paidCents,
      due,
      row.job,
      row.status,
      paymentLink(row.number),
      promiseDate,
      row.notes ?? null,
      row.sentSteps?.at(-1) ?? null,
      row.status === "promised" ? promiseDate : due,
      paidAt,
      created,
      created,
    ).run();

    await insertTimeline(db, invoiceId, "created", "Invoice created", `${row.job} for ${row.client}.`, created);
    if (row.status !== "draft") {
      await insertTimeline(db, invoiceId, "sent", "Invoice sent", `Sent to ${row.email}.`, created);
    }
    for (const step of row.sentSteps ?? []) {
      await db.prepare(
        "INSERT INTO reminders (id, invoice_id, step, subject, body, llm_source, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(id(), invoiceId, step, `Earlier reminder ${step}`, `Seeded ${step} reminder for ${row.number}.`, "seed", created).run();
    }
    if (row.status === "promised" && promiseDate) {
      await insertTimeline(db, invoiceId, "reply", "Promise to pay", `${row.client} promised payment on ${promiseDate}.`, created);
    }
    if (row.status === "partial") {
      await insertTimeline(db, invoiceId, "payment", "Partial payment", `Received $6,400 toward ${row.number}.`, created);
    }
    if (row.status === "paid") {
      await insertTimeline(db, invoiceId, "payment", "Paid in full", `${row.client} paid ${row.number}.`, created);
    }
    if (row.status === "disputed") {
      await insertTimeline(db, invoiceId, "reply", "Dispute opened", row.notes ?? "Client disputed the invoice.", created);
      await db.prepare(
        "INSERT INTO owner_tasks (id, invoice_id, client_name, title, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(id(), invoiceId, row.client, `Call ${row.client}`, "Client disputed the drywall change order.", "open", created).run();
    }
    if (row.number === "CO-2405" || row.number === "CO-2404") {
      await db.prepare(
        "INSERT INTO owner_tasks (id, invoice_id, client_name, title, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(id(), invoiceId, row.client, `Call ${row.client}`, "Reminder sequence finished; owner should call.", "open", created).run();
    }
  }

  await db.prepare(
    "INSERT INTO email_log (id, invoice_id, to_addr, subject, body, provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(
    id(),
    null,
    "owen.blake@example.com",
    "Upcoming invoice CO-2409",
    "Seeded reminder already logged for the garage door trim invoice.",
    "log",
    created,
  ).run();
}

export function seedInvoiceCount(): number {
  return SEED.length;
}
