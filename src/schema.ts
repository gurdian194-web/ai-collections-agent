export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  amount_paid_cents INTEGER NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  job TEXT NOT NULL,
  status TEXT NOT NULL,
  payment_link TEXT NOT NULL,
  promise_date TEXT,
  notes TEXT,
  last_reminder_step TEXT,
  next_action_at TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS timeline (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  step TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  llm_source TEXT NOT NULL,
  sent_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS replies (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  body TEXT NOT NULL,
  intent TEXT NOT NULL,
  promise_date TEXT,
  summary TEXT,
  suggested_response TEXT NOT NULL,
  llm_source TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS owner_tasks (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_log (
  id TEXT PRIMARY KEY,
  invoice_id TEXT,
  to_addr TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  provider TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_due ON invoices(due_date);
CREATE INDEX IF NOT EXISTS idx_timeline_invoice ON timeline(invoice_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reminders_invoice ON reminders(invoice_id, step);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON owner_tasks(status, created_at);
CREATE INDEX IF NOT EXISTS idx_email_created ON email_log(created_at);
`;
