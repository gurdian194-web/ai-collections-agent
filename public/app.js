const state = {
  view: "dashboard",
  data: null,
  selected: null,
};

const titles = {
  dashboard: "Dashboard",
  invoices: "Invoices",
  calls: "Owner calls",
  outbox: "Outbox",
  new: "New invoice",
};

const statusLabel = {
  draft: "Draft",
  sent: "Sent",
  due_soon: "Due soon",
  overdue: "Overdue",
  promised: "Promised",
  partial: "Partial",
  paid: "Paid",
  disputed: "Disputed",
};

const money = (cents) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format((cents || 0) / 100);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return "";
  }
  return "";
}

async function api(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

async function load() {
  state.data = await api("/api/dashboard");
  render();
  setStatus(`${state.data.invoices.length} invoices · ${state.data.llm} · demo outbox`);
}

function renderMetrics() {
  const m = state.data.metrics;
  const cards = [
    ["Outstanding", money(m.outstandingCents)],
    ["Overdue", money(m.overdueCents)],
    ["Collected this month", money(m.collectedThisMonthCents)],
    ["Owner calls", m.callCount],
  ];
  document.getElementById("metrics").innerHTML = cards.map(([label, value]) => `
    <article class="rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-4">
      <p class="text-xs uppercase tracking-[0.16em] text-[#8a6a52]">${escapeHtml(label)}</p>
      <p class="font-display mt-2 text-3xl">${escapeHtml(value)}</p>
    </article>
  `).join("");

  const aging = [
    ["Current", m.aging.current],
    ["1–30 days", m.aging["1-30"]],
    ["31–60 days", m.aging["31-60"]],
    ["60+ days", m.aging["60+"]],
  ];
  document.getElementById("aging").innerHTML = aging.map(([label, value]) => `
    <article class="rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-4">
      <p class="text-xs uppercase tracking-[0.16em] text-[#8a6a52]">Aging · ${escapeHtml(label)}</p>
      <p class="mt-2 text-2xl font-semibold">${escapeHtml(money(value))}</p>
    </article>
  `).join("");
}

function statusPill(status) {
  const tones = {
    draft: "bg-[#efe6d8] text-[#6d6256]",
    sent: "bg-[#e4efe8] text-[#24382e]",
    due_soon: "bg-[#f3e2c8] text-[#8a4b16]",
    overdue: "bg-[#f4d6cc] text-[#8a2f16]",
    promised: "bg-[#dde7f4] text-[#244066]",
    partial: "bg-[#efe4f4] text-[#5a2d6b]",
    paid: "bg-[#dcead8] text-[#245c32]",
    disputed: "bg-[#f4d0d0] text-[#7a1f1f]",
  };
  return `<span class="rounded-full px-2 py-1 text-xs ${tones[status] || tones.draft}">${escapeHtml(statusLabel[status] || status)}</span>`;
}

function invoiceTable(rows) {
  if (!rows.length) return `<p class="text-[#6d6256]">No invoices yet.</p>`;
  return `
    <div class="overflow-x-auto rounded-2xl border border-[#e4d8c6] bg-[#fffdf9]">
      <table class="min-w-full text-left text-sm">
        <thead class="border-b border-[#e4d8c6] text-xs uppercase tracking-[0.14em] text-[#8a6a52]">
          <tr>
            <th class="px-4 py-3">Invoice</th>
            <th class="px-4 py-3">Client</th>
            <th class="px-4 py-3">Job</th>
            <th class="px-4 py-3">Due</th>
            <th class="px-4 py-3">Balance</th>
            <th class="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((invoice) => `
            <tr class="cursor-pointer border-b border-[#f0e6d8] hover:bg-[#faf6ef]" data-invoice="${escapeHtml(invoice.id)}">
              <td class="px-4 py-3 font-medium">${escapeHtml(invoice.number)}</td>
              <td class="px-4 py-3">${escapeHtml(invoice.client_name)}</td>
              <td class="px-4 py-3">${escapeHtml(invoice.job)}</td>
              <td class="px-4 py-3">${escapeHtml(invoice.due_date)}</td>
              <td class="px-4 py-3">${escapeHtml(money(invoice.remaining_cents))}</td>
              <td class="px-4 py-3">${statusPill(invoice.status)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderDashboard() {
  const overdue = state.data.invoices.filter((invoice) => invoice.status === "overdue" || invoice.status === "partial");
  return `
    <div class="mb-6">${invoiceTable(state.data.invoices)}</div>
    <div class="grid gap-4 lg:grid-cols-2">
      <section class="rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-4">
        <h3 class="font-display text-2xl">Needs a call</h3>
        ${renderCalls()}
      </section>
      <section class="rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-4">
        <h3 class="font-display text-2xl">Open balances</h3>
        <p class="mt-2 text-sm text-[#6d6256]">${overdue.length} invoices are overdue or partially paid. Open a row to see the reminder timeline and paste a client reply.</p>
      </section>
    </div>
  `;
}

function renderCalls() {
  if (!state.data.tasks.length) return `<p class="mt-3 text-sm text-[#6d6256]">No owner calls right now.</p>`;
  return `<ul class="mt-3 space-y-3">${state.data.tasks.map((task) => `
    <li class="rounded-xl border border-[#e4d8c6] p-3">
      <p class="font-medium">${escapeHtml(task.title)}</p>
      <p class="text-sm text-[#6d6256]">${escapeHtml(task.reason)}</p>
      <button data-task="${escapeHtml(task.id)}" class="mt-2 text-sm text-[#c45c26]">Mark called</button>
    </li>
  `).join("")}</ul>`;
}

function renderOutbox() {
  if (!state.data.outbox.length) return `<p class="text-[#6d6256]">No emails logged yet. Run today's reminders to fill the outbox.</p>`;
  return `<div class="space-y-3">${state.data.outbox.map((message) => `
    <article class="rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-4">
      <p class="text-xs uppercase tracking-[0.14em] text-[#8a6a52]">${escapeHtml(message.provider)} · ${escapeHtml(message.to_addr)}</p>
      <h3 class="mt-1 font-medium">${escapeHtml(message.subject)}</h3>
      <pre class="mt-2 whitespace-pre-wrap font-sans text-sm text-[#3f3830]">${escapeHtml(message.body)}</pre>
    </article>
  `).join("")}</div>`;
}

function renderNew() {
  return `
    <div class="grid gap-6 lg:grid-cols-2">
      <form id="invoice-form" class="space-y-3 rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-5">
        <h3 class="font-display text-2xl">Create invoice</h3>
        <input name="client" required placeholder="Client name" class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" />
        <input name="email" type="email" required placeholder="Client email" class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" />
        <input name="amount" required placeholder="Amount (USD)" class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" />
        <input name="dueDate" type="date" required class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" />
        <input name="job" required placeholder="Job or project" class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" />
        <input name="paymentLink" placeholder="Payment link (optional https)" class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" />
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" name="sent" /> Mark as sent</label>
        <button class="rounded-xl bg-[#24382e] px-4 py-2 text-white">Save invoice</button>
      </form>
      <form id="import-form" class="space-y-3 rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-5">
        <h3 class="font-display text-2xl">Import CSV</h3>
        <p class="text-sm text-[#6d6256]">Columns: client, email, amount, due_date, job</p>
        <textarea name="csv" rows="10" class="w-full rounded-xl border border-[#e4d8c6] px-3 py-2" placeholder="client,email,amount,due_date,job"></textarea>
        <button class="rounded-xl bg-[#c45c26] px-4 py-2 text-white">Import invoices</button>
      </form>
    </div>
  `;
}

function render() {
  document.getElementById("view-title").textContent = titles[state.view];
  document.querySelectorAll(".nav-btn").forEach((button) => {
    button.classList.toggle("bg-[#3f5c4c]", button.dataset.view === state.view);
  });
  renderMetrics();
  const view = document.getElementById("view");
  if (state.view === "dashboard") view.innerHTML = renderDashboard();
  if (state.view === "invoices") view.innerHTML = invoiceTable(state.data.invoices);
  if (state.view === "calls") view.innerHTML = `<section class="rounded-2xl border border-[#e4d8c6] bg-[#fffdf9] p-4">${renderCalls()}</section>`;
  if (state.view === "outbox") view.innerHTML = renderOutbox();
  if (state.view === "new") view.innerHTML = renderNew();
}

async function openInvoice(id) {
  const detail = await api(`/api/invoices/${id}`);
  state.selected = detail;
  const invoice = detail.invoice;
  const pay = safeHttpUrl(invoice.payment_link);
  const drawer = document.getElementById("drawer");
  drawer.classList.remove("hidden");
  drawer.innerHTML = `
    <div class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs uppercase tracking-[0.16em] text-[#8a6a52]">${escapeHtml(invoice.number)}</p>
        <h3 class="font-display text-3xl">${escapeHtml(invoice.client_name)}</h3>
        <p class="text-sm text-[#6d6256]">${escapeHtml(invoice.job)}</p>
      </div>
      <button id="close-drawer" class="rounded-xl border border-[#e4d8c6] px-3 py-1">Close</button>
    </div>
    <div class="mt-4 flex flex-wrap gap-2">${statusPill(invoice.status)}<span class="text-sm">${escapeHtml(money(invoice.remaining_cents))} remaining · due ${escapeHtml(invoice.due_date)}</span></div>
    <p class="mt-3 text-sm">Payment link: ${pay ? `<a class="text-[#c45c26]" href="${escapeHtml(pay)}" target="_blank" rel="noreferrer">${escapeHtml(pay)}</a>` : "None"}</p>
    <div class="mt-4 flex flex-wrap gap-2">
      ${invoice.status === "draft" ? `<button id="mark-sent" class="rounded-xl bg-[#24382e] px-3 py-2 text-sm text-white">Mark sent</button>` : ""}
      ${invoice.status !== "paid" ? `<button id="record-pay" class="rounded-xl border border-[#e4d8c6] px-3 py-2 text-sm">Record payment</button>` : ""}
    </div>
    <h4 class="mt-6 font-medium">Timeline</h4>
    <ol class="mt-2 space-y-3">${detail.timeline.map((event) => `
      <li class="rounded-xl border border-[#e4d8c6] p-3">
        <p class="text-xs uppercase tracking-[0.14em] text-[#8a6a52]">${escapeHtml(event.kind)}</p>
        <p class="font-medium">${escapeHtml(event.title)}</p>
        <pre class="mt-1 whitespace-pre-wrap font-sans text-sm text-[#3f3830]">${escapeHtml(event.body)}</pre>
      </li>
    `).join("")}</ol>
    <h4 class="mt-6 font-medium">Client reply</h4>
    <p class="text-sm text-[#6d6256]">Paste a reply or try a sample. Llama classifies the intent and drafts a response.</p>
    <div class="mt-2 flex flex-wrap gap-2 text-sm">
      <button class="sample-reply rounded-full border border-[#e4d8c6] px-3 py-1" data-reply="We already paid this invoice yesterday by ACH.">Paid</button>
      <button class="sample-reply rounded-full border border-[#e4d8c6] px-3 py-1" data-reply="Sorry for the delay. I will pay the remaining balance on Friday.">Promise</button>
      <button class="sample-reply rounded-full border border-[#e4d8c6] px-3 py-1" data-reply="This amount is wrong. We never signed that change order.">Dispute</button>
    </div>
    <textarea id="reply-box" rows="4" class="mt-3 w-full rounded-xl border border-[#e4d8c6] px-3 py-2" placeholder="Paste the client reply"></textarea>
    <button id="classify-reply" class="mt-2 rounded-xl bg-[#c45c26] px-4 py-2 text-white">Classify reply</button>
    <div id="reply-result" class="mt-3"></div>
  `;
}

async function runReminders() {
  setStatus("Writing today's reminders with Llama…");
  const result = await api("/api/jobs/reminders", { method: "POST", body: "{}" });
  await load();
  state.view = "outbox";
  render();
  const sources = result.generated.map((item) => item.source);
  const llamaCount = sources.filter((source) => source === "workers-ai").length;
  setStatus(`Generated ${result.count} actions · ${llamaCount} written by Workers AI`);
}

document.addEventListener("click", async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  try {
    if (target.dataset.view) {
      state.view = target.dataset.view;
      render();
    }
    const invoiceRow = target.closest("[data-invoice]");
    if (invoiceRow instanceof HTMLElement && invoiceRow.dataset.invoice) await openInvoice(invoiceRow.dataset.invoice);
    if (target.id === "close-drawer") document.getElementById("drawer").classList.add("hidden");
    if (target.id === "run-reminders" || target.id === "run-reminders-mobile") await runReminders();
    if (target.id === "reset-demo") {
      await api("/api/demo/reset", { method: "POST", body: "{}" });
      document.getElementById("drawer").classList.add("hidden");
      await load();
    }
    if (target.dataset.task) {
      await api(`/api/tasks/${target.dataset.task}/done`, { method: "POST", body: "{}" });
      await load();
    }
    if (target.classList.contains("sample-reply")) {
      document.getElementById("reply-box").value = target.dataset.reply || "";
    }
    if (target.id === "classify-reply" && state.selected) {
      const reply = document.getElementById("reply-box").value;
      setStatus("Classifying reply with Llama…");
      const result = await api(`/api/invoices/${state.selected.invoice.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ reply }),
      });
      await load();
      await openInvoice(state.selected.invoice.id);
      document.getElementById("reply-result").innerHTML = `
        <div class="rounded-xl border border-[#e4d8c6] p-3">
          <p class="text-sm"><strong>Intent:</strong> ${escapeHtml(result.classification.intent)} · ${escapeHtml(result.classification.source)}</p>
          <p class="mt-1 text-sm">${escapeHtml(result.classification.summary)}</p>
          <pre class="mt-2 whitespace-pre-wrap font-sans text-sm">${escapeHtml(result.suggestedResponse)}</pre>
        </div>
      `;
      setStatus(`Reply classified as ${result.classification.intent} by ${result.classification.source}`);
    }
    if (target.id === "mark-sent" && state.selected) {
      await api(`/api/invoices/${state.selected.invoice.id}/send`, { method: "POST", body: "{}" });
      await load();
      await openInvoice(state.selected.invoice.id);
    }
    if (target.id === "record-pay" && state.selected) {
      const amount = prompt("Payment amount in USD");
      if (!amount) return;
      await api(`/api/invoices/${state.selected.invoice.id}/pay`, { method: "POST", body: JSON.stringify({ amount }) });
      await load();
      await openInvoice(state.selected.invoice.id);
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Something went wrong");
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  try {
    if (form.id === "invoice-form") {
      const data = new FormData(form);
      await api("/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          client: data.get("client"),
          email: data.get("email"),
          amount: data.get("amount"),
          dueDate: data.get("dueDate"),
          job: data.get("job"),
          paymentLink: data.get("paymentLink"),
          status: data.get("sent") ? "sent" : "draft",
        }),
      });
      state.view = "invoices";
      await load();
    }
    if (form.id === "import-form") {
      const data = new FormData(form);
      const result = await api("/api/invoices/import", {
        method: "POST",
        body: JSON.stringify({ csv: data.get("csv") }),
      });
      setStatus(`Imported ${result.imported} invoices`);
      state.view = "invoices";
      await load();
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Something went wrong");
  }
});

load().catch((error) => setStatus(error.message));
