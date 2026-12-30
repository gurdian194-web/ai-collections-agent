import { Hono } from "hono";
import {
  bootstrap,
  completeTask,
  createInvoice,
  getInvoiceDetail,
  handleReply,
  importInvoices,
  listDashboard,
  listOutbox,
  markSent,
  recordPayment,
  resetDemo,
  runReminders,
  type AppEnv,
} from "./app";
import { createEmailProvider, type CloudflareEmailBinding } from "./providers/email";
import { createLlmProvider } from "./providers/llm";
import { allowRequest, clientKey } from "./security";
import { durableObjectSql } from "./storage/adapters";
import { CollectionsStore } from "./storage/durable";

export { CollectionsStore };

type Bindings = {
  COLLECTIONS: DurableObjectNamespace<CollectionsStore>;
  AI?: Ai;
  ASSETS: Fetcher;
  EMAIL?: CloudflareEmailBinding;
  STORAGE?: string;
  DEMO_MODE?: string;
  LLM_MODEL?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
};

function appEnv(env: Bindings): AppEnv {
  return {
    db: durableObjectSql(env.COLLECTIONS.getByName("cedar-and-oak")),
    email: createEmailProvider({
      demoMode: env.DEMO_MODE !== "false",
      resendApiKey: env.RESEND_API_KEY,
      cloudflareEmail: env.EMAIL,
      from: env.EMAIL_FROM || "Cedar & Oak Collections <collections@cedarandoak.example>",
    }),
    llm: createLlmProvider(env.AI, env.LLM_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast"),
  };
}

function limited(request: Request, bucket: string, limit: number): boolean {
  return allowRequest(`${bucket}:${clientKey(request)}`, limit, 10 * 60 * 1000);
}

const app = new Hono<{ Bindings: Bindings }>();

app.onError((error, c) => {
  console.error(JSON.stringify({ event: "request.error", message: error.message }));
  return c.json({ error: error.message }, 400);
});

app.get("/api/health", async (c) => {
  const runtime = appEnv(c.env);
  await bootstrap(runtime);
  return c.json({
    ok: true,
    service: "ai-collections-agent",
    storage: "durable-object-sqlite",
    llm: runtime.llm.name,
    model: runtime.llm.model,
    email: runtime.email.name,
    demoMode: c.env.DEMO_MODE !== "false",
  });
});

app.get("/api/dashboard", async (c) => c.json(await listDashboard(appEnv(c.env))));
app.get("/api/outbox", async (c) => c.json(await listOutbox(appEnv(c.env))));
app.get("/api/invoices/:id", async (c) => {
  const detail = await getInvoiceDetail(appEnv(c.env), c.req.param("id"));
  if (!detail) return c.json({ error: "Invoice not found" }, 404);
  return c.json(detail);
});
app.post("/api/invoices", async (c) => {
  if (!limited(c.req.raw, "invoice-create", 20)) return c.json({ error: "Too many requests. Try again shortly." }, 429);
  return c.json(await createInvoice(appEnv(c.env), await c.req.json()));
});
app.post("/api/invoices/import", async (c) => {
  if (!limited(c.req.raw, "invoice-import", 10)) return c.json({ error: "Too many requests. Try again shortly." }, 429);
  const body = await c.req.json<{ csv?: string }>();
  return c.json(await importInvoices(appEnv(c.env), body.csv ?? ""));
});
app.post("/api/invoices/:id/send", async (c) => c.json(await markSent(appEnv(c.env), c.req.param("id"))));
app.post("/api/invoices/:id/pay", async (c) => {
  const body = await c.req.json<{ amount?: unknown }>();
  return c.json(await recordPayment(appEnv(c.env), c.req.param("id"), body.amount));
});
app.post("/api/invoices/:id/reply", async (c) => {
  if (!limited(c.req.raw, "invoice-reply", 20)) return c.json({ error: "Too many requests. Try again shortly." }, 429);
  const body = await c.req.json<{ reply?: string }>();
  return c.json(await handleReply(appEnv(c.env), c.req.param("id"), body.reply));
});
app.post("/api/jobs/reminders", async (c) => {
  if (!limited(c.req.raw, "reminders", 12)) return c.json({ error: "Too many requests. Try again shortly." }, 429);
  return c.json(await runReminders(appEnv(c.env)));
});
app.post("/api/tasks/:id/done", async (c) => c.json(await completeTask(appEnv(c.env), c.req.param("id"))));
app.post("/api/demo/reset", async (c) => {
  await resetDemo(appEnv(c.env));
  return c.json({ ok: true });
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    ctx.waitUntil(runReminders(appEnv(env)));
  },
};
