# AI Collections Agent

An accounts-receivable and payment-reminder agent for small US contractors and service businesses. Invoices live on a collections desk. A daily sequence sends calm reminders before and after the due date. When a client replies, Llama classifies the intent, updates the invoice, and drafts a response. Disputes and broken promises become an owner call list.

**Live demo:** [https://ai-collections-agent.gurdian194.workers.dev](https://ai-collections-agent.gurdian194.workers.dev)

Built by **Iker Gurdian**. This is portfolio project 2. Project 1 is [Contractor AI Pipeline](https://github.com/gurdian194-web/contractor-ai-pipeline).

## The problem

Remodeling shops finish the job, send the invoice, and then chase payment between other work. Reminders go out late, or they go out too sharp. A client writes “I’ll pay Friday” or “this change order is wrong,” and the note sits in an inbox. Cash sits in 30- and 60-day buckets because nobody owns the follow-up.

## How it works

AI Collections Agent keeps that path in one Worker:

1. **Track invoices** with client, email, amount, due date, job, payment link, and status: draft, sent, due soon, overdue, promised, partial, paid, disputed.
2. **Remind on a calm sequence:** 3 days before due, on the due date, then 3, 7, and 14 days overdue. After that, the owner gets a call task.
3. **Write each reminder** with Meta Llama 3.1 8B Instruct on Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`). Copy is short, polite, and personalized to the client and job. A deterministic template takes over if the model is unavailable or the draft is unusable.
4. **Read replies.** Paste or simulate a client message. Llama classifies paid, promise to pay, partial, dispute, extension request, or question, then updates status and drafts a suggested response.
5. **Escalate to a person.** Disputes and promises that slip past their date create an owner task: “Call \<client\>”.
6. **Show the books.** Outstanding balance, overdue total, AR aging (current, 1–30, 31–60, 60+), collected this month, invoice timelines, and the call list.

Demo mode logs every email to the outbox. Nothing is sent to a real inbox. The email provider interface is ready for Resend or Cloudflare Email when credentials exist.

## Architecture

```mermaid
flowchart LR
  Owner[Owner dashboard] --> API[Cloudflare Worker API]
  Visitor[Demo visitor] --> API
  Cron[Daily cron] --> API
  API --> DO[(SQLite Durable Object)]
  API --> AI[Workers AI Llama 3.1]
  API --> Fallback[Deterministic fallback]
  API --> Outbox[Demo outbox]
  API -.-> Mail[Resend or Cloudflare Email]
```

The live Worker stores invoices, reminders, replies, tasks, and the outbox in a SQLite-backed Durable Object (`CollectionsStore`). It does not use D1. The daily cron runs the reminder sequence. **Run today's reminders** does the same work on demand so a visitor can watch it happen.

## Screenshots

![Collections dashboard](docs/screenshots/dashboard.png)

![Outbox after Llama reminders](docs/screenshots/outbox.png)

![Reply classified as a promise to pay](docs/screenshots/reply-classified.png)

## Stack

- TypeScript Cloudflare Worker with Hono
- SQLite Durable Object storage (`new_sqlite_classes`)
- Cloudflare Workers AI: `@cf/meta/llama-3.1-8b-instruct-fast`
- Tailwind dashboard
- Vitest: 21 tests for the reminder sequence, aging, reply classification, reminder copy, request security, and Durable Object SQLite storage

## Demo shop

The sample company is **Cedar & Oak Remodeling** in Denver. Seed data includes invoices across every status, including items that are due for a reminder today.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run css
npx wrangler dev --local --port 8787
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). Local Wrangler stores the desk in a SQLite-backed Durable Object. Workers AI needs a Cloudflare login for live Llama; without the binding, the deterministic fallback still writes reminders and classifies replies.

## Test

```bash
npm test
```

The suite covers the reminder schedule, AR aging, reply classification, reminder copy, request security, and SQLite storage.

## Demo script

1. Open the dashboard and check outstanding, overdue, aging, and collected totals.
2. Click **Run today's reminders**. New messages land in the outbox, written by Llama when Workers AI is bound.
3. Open an overdue invoice, paste a reply such as “I will pay the remaining balance on Friday,” and classify it.
4. Confirm the status, timeline, suggested response, and owner call list update.
5. Create or import an invoice, then use **Reset sample data** to restore the seeded shop.

## Configuration

Copy `.env.example` to `.dev.vars` for local secrets. Do not commit real keys.

| Name | Purpose |
| --- | --- |
| `RESEND_API_KEY` | Optional. Sends real email through Resend when demo mode is off. |
| `EMAIL_FROM` | Optional from-address for Cloudflare Email Sending. |
| `LLM_MODEL` | Workers AI model id. Default `@cf/meta/llama-3.1-8b-instruct-fast`. |
| `DEMO_MODE` | Set in `wrangler.jsonc`. Email stays in the outbox while this is true. |

`wrangler.jsonc` keeps the Worker name `ai-collections-agent` and the AI, Durable Object, assets, and cron bindings. It does not include account IDs or API tokens.

## Deploy

```bash
npm run deploy
```

The default deploy stores the collections desk in the `CollectionsStore` Durable Object with SQLite. It does not create or modify a D1 database.

The Worker serves the dashboard, invoice API, reply classifier, outbox, and the daily reminder cron. Reminders call `@cf/meta/llama-3.1-8b-instruct-fast` through the Workers AI binding.

Health check: `GET /api/health` reports `durable-object-sqlite` and `workers-ai` on the live Worker.

## Project layout

```
src/domain/        statuses, aging, reminder sequence, reply classification, copy
src/providers/     LLM and email interfaces
src/app.ts         collections use cases
src/index.ts       Worker routes and cron
src/storage/       Durable Object SQLite store
public/            dashboard
migrations/        SQL schema used by the Durable Object
tests/             sequence, aging, classification, security, DO storage
```

## Author

Iker Gurdian

## License

MIT. See [LICENSE](LICENSE).
