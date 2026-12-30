import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SCHEMA } from "../src/schema";
import { ensureSeeded, seedInvoiceCount } from "../src/seed";
import { sqlDbFromRunner } from "../src/storage/sql-db";

function openMemoryDb() {
  const db = new DatabaseSync(":memory:");
  const sql = sqlDbFromRunner({
    all(query, params) {
      return db.prepare(query).all(...params) as Record<string, unknown>[];
    },
    run(query, params) {
      db.prepare(query).run(...params);
    },
    exec(query) {
      db.exec(query);
    },
  });
  return { db, sql };
}

describe("Durable Object SQLite storage", () => {
  it("keeps the Worker schema aligned with the SQL migration", () => {
    const migration = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8");
    const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
    expect(normalize(SCHEMA)).toBe(normalize(migration));
  });

  it("applies the schema, seeds the demo shop, and reads an invoice back", async () => {
    const { sql } = openMemoryDb();
    await sql.exec?.(SCHEMA);
    await ensureSeeded(sql, "2026-12-30");

    const count = await sql.prepare("SELECT COUNT(*) AS count FROM invoices").first<{ count: number }>();
    expect(count?.count).toBe(seedInvoiceCount());

    const invoice = await sql.prepare("SELECT client_name, job, status FROM invoices WHERE number = ?").bind("CO-2408").first<{
      client_name: string;
      job: string;
      status: string;
    }>();
    expect(invoice).toEqual({ client_name: "Marisol Vega", job: "Water heater swap", status: "overdue" });
  });

  it("binds parameters instead of interpolating invoice input", async () => {
    const { sql } = openMemoryDb();
    await sql.exec?.(SCHEMA);
    await sql.prepare(
      `INSERT INTO invoices (
        id, number, client_name, client_email, amount_cents, amount_paid_cents, due_date, job, status,
        payment_link, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      "inv-1",
      "CO-9999",
      "O'Hara <script>",
      "ohara@example.com",
      1000,
      0,
      "2026-12-30",
      "Fence",
      "draft",
      "https://pay.cedarandoak.example/inv/co-9999",
      "2026-12-30T00:00:00.000Z",
      "2026-12-30T00:00:00.000Z",
    ).run();

    const row = await sql.prepare("SELECT client_name FROM invoices WHERE id = ?").bind("inv-1").first<{ client_name: string }>();
    expect(row?.client_name).toBe("O'Hara <script>");
    const missing = await sql.prepare("SELECT client_name FROM invoices WHERE id = ?").bind("missing").first();
    expect(missing).toBeNull();
  });
});
