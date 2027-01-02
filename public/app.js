const state = {
  view: "dashboard",
  data: null,
  selected: null,
  filter: "open",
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

const statusTone = {
  draft: "outline",
  sent: "mint",
  due_soon: "amber",
  overdue: "coral",
  promised: "blue",
  partial: "violet",
  paid: "mint",
  disputed: "red",
};

const money = (cents) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format((cents || 0) / 100);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
  invoice: '<path d="M6.5 3.5h11v17l-2.75-1.6L12 20.5l-2.75-1.6L6.5 20.5z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
  phone: '<path d="M7.2 4.5h2.6l1.4 3.8-1.9 1.3a9 9 0 0 0 5.1 5.1l1.3-1.9 3.8 1.4v2.6a1.8 1.8 0 0 1-2 1.8A14.5 14.5 0 0 1 5.4 6.5a1.8 1.8 0 0 1 1.8-2z"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bolt: '<path d="M13 3.5 6 13.5h5l-1 7 7-10h-5z"/>',
  reset: '<path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M5 4.5V8h3.5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 4.5 3.5 19h17z"/><path d="M12 10v4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  arrow: '<path d="M5 12h13"/><path d="m13 6 6 6-6 6"/>',
  spark: '<path d="M12 4v4M12 16v4M4 12h4M16 12h4M6.5 6.5l2.5 2.5M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5"/>',
  upload: '<path d="M12 15V4.5"/><path d="m7.5 9 4.5-4.5L16.5 9"/><path d="M5 15v4.5h14V15"/>',
};

function icon(name, attrs = "") {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${attrs}>${ICONS[name] || ""}</svg>`;
}

function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((slot) => { slot.outerHTML = icon(slot.dataset.icon); });
}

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

/* ---------- Network + feedback ---------- */
let inflight = 0;
function progress(on) {
  const bar = document.getElementById("progress");
  inflight = Math.max(0, inflight + (on ? 1 : -1));
  bar.classList.toggle("is-busy", inflight > 0);
  bar.classList.toggle("is-done", inflight === 0);
}

async function api(path, options) {
  progress(true);
  try {
    const response = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Request failed");
    return payload;
  } finally {
    progress(false);
  }
}

function setStatus(text) {
  document.getElementById("status-text").textContent = text;
}

function toast(text, kind = "ok") {
  const root = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = `toast ${kind === "error" ? "error" : ""}`;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.innerHTML = `${icon(kind === "error" ? "alert" : "check")}<span>${escapeHtml(text)}</span>`;
  root.appendChild(el);
  window.setTimeout(() => { el.classList.add("out"); window.setTimeout(() => el.remove(), 240); }, 3400);
}

async function busy(button, task) {
  if (!button) return task();
  const original = button.innerHTML;
  button.classList.add("is-busy");
  button.setAttribute("aria-busy", "true");
  button.innerHTML = `<span class="spin" aria-hidden="true"></span>${escapeHtml(button.textContent.trim())}`;
  try {
    return await task();
  } finally {
    button.classList.remove("is-busy");
    button.removeAttribute("aria-busy");
    button.innerHTML = original;
  }
}

async function load() {
  state.data = await api("/api/dashboard");
  render();
  setStatus(`${state.data.invoices.length} invoices · ${state.data.llm} · demo outbox`);
}

/* ---------- Helpers ---------- */
function daysLate(invoice) {
  const today = Date.parse(`${state.data?.today || new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const due = Date.parse(`${invoice.due_date}T00:00:00Z`);
  if (!Number.isFinite(today) || !Number.isFinite(due)) return 0;
  return Math.round((today - due) / 86400000);
}

function ageTone(invoice) {
  if (invoice.status === "paid") return { tone: "mint", edge: "var(--mint)", text: "Paid" };
  if (invoice.status === "draft") return { tone: "outline", edge: "var(--faint)", text: "Draft" };
  const d = daysLate(invoice);
  if (d > 60) return { tone: "red", edge: "var(--red)", text: `${d} days late` };
  if (d > 30) return { tone: "coral", edge: "var(--coral)", text: `${d} days late` };
  if (d > 0) return { tone: "amber", edge: "var(--amber)", text: `${d} day${d === 1 ? "" : "s"} late` };
  if (d === 0) return { tone: "mint", edge: "var(--mint)", text: "Due today" };
  return { tone: "mint", edge: "var(--mint)", text: `Due in ${-d} day${d === -1 ? "" : "s"}` };
}

function initials(name) {
  return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function statusPill(status) {
  return `<span class="pill ${statusTone[status] || "outline"}"><i></i>${escapeHtml(statusLabel[status] || status)}</span>`;
}

function paidShare(invoice) {
  const total = invoice.amount_cents || 0;
  if (!total) return 0;
  return Math.max(0, Math.min(1, (total - (invoice.remaining_cents || 0)) / total));
}

function roll(root) {
  root.querySelectorAll("[data-roll]").forEach((el) => {
    const target = Number(el.dataset.roll);
    const format = el.dataset.format;
    const show = (v) => (format === "money" ? money(v) : format === "pct" ? `${Math.round(v)}%` : String(Math.round(v)));
    if (reduceMotion || !Number.isFinite(target)) { el.textContent = show(target); return; }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 1100);
      el.textContent = show(target * (1 - Math.pow(1 - t, 4)));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function emptyState(title, text) {
  return `<div class="empty">
    <svg viewBox="0 0 120 60" fill="none" aria-hidden="true"><rect x="4" y="24" width="92" height="12" rx="6" fill="rgba(255,255,255,.05)"/><rect x="4" y="24" width="40" height="12" rx="6" fill="rgba(62,230,168,.25)"/><circle cx="108" cy="30" r="8" stroke="#3ee6a8" stroke-width="2.5"/></svg>
    <h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></div>`;
}

function viewHead(eyebrow, title, lede, actions = "") {
  return `<div class="view-head">
    <div><p class="label">${eyebrow}</p><h1>${title}</h1>${lede ? `<p>${lede}</p>` : ""}</div>
    ${actions ? `<div class="actions">${actions}</div>` : ""}
  </div>`;
}

/* ---------- Dashboard ---------- */
function renderHero() {
  const m = state.data.metrics;
  const a = m.aging;
  const buckets = [
    ["b60", "60+ days", a["60+"], "var(--red)"],
    ["b31", "31–60 days", a["31-60"], "var(--coral)"],
    ["b1", "1–30 days", a["1-30"], "var(--amber)"],
    ["bc", "Current", a.current, "var(--mint)"],
  ];
  const total = buckets.reduce((sum, bucket) => sum + bucket[2], 0) || 1;
  const collected = m.collectedThisMonthCents || 0;
  const share = collected + m.outstandingCents > 0 ? collected / (collected + m.outstandingCents) : 0;
  const C = 2 * Math.PI * 84;
  const lanes = buckets.filter((bucket) => bucket[2] > 0).map(([cls, label, value]) => `<span class="lane ${cls}" style="flex:${value}" title="${escapeHtml(label)}: ${escapeHtml(money(value))}"></span>`).join("");
  return `
    <section class="card hero" aria-label="Money on its way home">
      <div class="hero-main">
        <p class="label"><span class="live" aria-hidden="true"></span>Outstanding · ${m.openInvoices} open invoices</p>
        <p class="hero-num" data-roll="${m.outstandingCents}" data-format="money">${money(m.outstandingCents)}</p>
        <p class="hero-sub"><b>${money(m.overdueCents)}</b> of it is overdue. The agent is already following up.</p>
      </div>
      <div class="gauge" style="--c:${C.toFixed(1)};--off:${(C * (1 - share)).toFixed(1)}" aria-label="${Math.round(share * 100)}% of this month's money is collected">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ff2c6"/><stop offset="1" stop-color="#2fd696"/></linearGradient></defs>
          <circle class="track" cx="100" cy="100" r="84"/>
          <circle class="arc" cx="100" cy="100" r="84"/>
        </svg>
        <div class="center"><span class="num" data-roll="${Math.round(share * 100)}" data-format="pct">${Math.round(share * 100)}%</span><span>collected</span></div>
        <p class="gauge-note"><b data-roll="${collected}" data-format="money">${money(collected)}</b>collected this month</p>
      </div>
      <div class="runway">
        <div class="runway-head">
          <p class="label">The runway · every open dollar by age, heading home</p>
          <span class="pill mint"><i></i>${money(collected)} home this month</span>
        </div>
        <div class="track-wrap">
          <div class="lanes" role="img" aria-label="Aging: ${buckets.map(([, label, value]) => `${label} ${money(value)}`).join(", ")}">
            ${lanes || `<span class="lane bc" style="flex:1"></span>`}
            <span class="pulses" aria-hidden="true"><i></i><i></i><i></i></span>
          </div>
          <span class="home">${icon("home")}Collected</span>
        </div>
        <div class="buckets">
          ${buckets.map(([, label, value, color]) => `
            <div class="bucket">
              <span class="label"><i style="background:${color};box-shadow:0 0 10px ${color}"></i>${escapeHtml(label)}</span>
              <span class="num" data-roll="${value}" data-format="money">${money(value)}</span>
              <span class="share">${Math.round((value / total) * 100)}% of open</span>
            </div>`).join("")}
        </div>
      </div>
    </section>`;
}

function invoiceRows(rows, { head = true } = {}) {
  if (!rows.length) return emptyState("Nothing here", "No invoices match this view yet.");
  return `
    ${head ? `<div class="rows-head"><span></span><span>Client</span><span class="job">Job</span><span>Status</span><span>Balance</span></div>` : ""}
    <div class="rows filled-target">
      ${rows.map((invoice) => {
        const age = ageTone(invoice);
        return `
          <button class="inv" data-invoice="${escapeHtml(invoice.id)}" style="--edge:${age.edge}">
            <span class="avatar">${escapeHtml(initials(invoice.client_name))}</span>
            <span style="min-width:0"><span class="who">${escapeHtml(invoice.client_name)}</span><span class="what">${escapeHtml(invoice.number)} · <span style="color:${age.edge}">${escapeHtml(age.text)}</span></span></span>
            <span class="job">${escapeHtml(invoice.job)}</span>
            <span class="state">
              ${statusPill(invoice.status)}
              <span class="paidbar" aria-hidden="true"><b style="--p:${paidShare(invoice).toFixed(3)}"></b></span>
            </span>
            <span class="amt">${escapeHtml(money(invoice.remaining_cents))}</span>
          </button>`;
      }).join("")}
    </div>`;
}

function renderCallList() {
  const tasks = state.data.tasks;
  if (!tasks.length) return emptyState("No calls needed", "The agent flags a call when a client disputes, ghosts the sequence or a promise slips.");
  return `<div class="calls">${tasks.map((task) => `
    <div class="call" id="task-${escapeHtml(task.id)}">
      <span class="ico">${icon("phone")}</span>
      <span style="min-width:0"><span class="t" style="display:block">${escapeHtml(task.title)}</span><span class="r" style="display:block">${escapeHtml(task.reason)}</span></span>
      <button class="btn btn-sm" data-task="${escapeHtml(task.id)}">${icon("check")}Mark called</button>
    </div>`).join("")}</div>`;
}

function renderDashboard() {
  const d = state.data;
  const m = d.metrics;
  const open = d.invoices.filter((invoice) => invoice.status !== "paid" && invoice.status !== "draft");
  const worst = [...open].sort((a, b) => daysLate(b) - daysLate(a)).slice(0, 6);
  const promised = d.invoices.filter((invoice) => invoice.status === "promised").length;
  return `
    ${viewHead(escapeHtml(d.company || "Cedar & Oak Remodeling"), "Bring it home.", "Every open invoice, by how far it still has to travel. Open one to see the reminder trail or paste a client reply.", `<button class="btn" data-goto="new">${icon("plus")}New invoice</button>`)}
    <div class="stack stagger">
      ${renderHero()}
      <div class="kpis">
        <div class="card kpi"><span class="label">Collected this month</span><span class="num" data-roll="${m.collectedThisMonthCents}" data-format="money">${money(m.collectedThisMonthCents)}</span><p class="hint">payments recorded</p></div>
        <div class="card kpi"><span class="label">Promised</span><span class="num" data-roll="${promised}">${promised}</span><p class="hint">clients gave a pay date</p></div>
        <div class="card kpi"><span class="label">Owner calls</span><span class="num" data-roll="${m.callCount}">${m.callCount}</span><p class="hint">need a human voice</p></div>
      </div>
      <div class="grid-2">
        <section class="card">
          <div class="card-h"><h2>Furthest from home</h2><button class="btn btn-quiet btn-sm" data-goto="invoices">All invoices${icon("arrow")}</button></div>
          ${invoiceRows(worst, { head: false })}
        </section>
        <section class="card">
          <div class="card-h"><h2>Needs a call</h2><span class="pill coral"><i></i>${d.tasks.length} open</span></div>
          <div class="card-b">${renderCallList()}</div>
        </section>
      </div>
    </div>`;
}

/* ---------- Invoices ---------- */
const FILTERS = [
  ["open", "Open", (i) => i.status !== "paid" && i.status !== "draft"],
  ["overdue", "Overdue", (i) => i.status === "overdue" || i.status === "partial"],
  ["promised", "Promised", (i) => i.status === "promised"],
  ["disputed", "Disputed", (i) => i.status === "disputed"],
  ["paid", "Paid", (i) => i.status === "paid"],
  ["all", "All", () => true],
];

function renderInvoices() {
  const invoices = state.data.invoices;
  const active = FILTERS.find(([key]) => key === state.filter) || FILTERS[0];
  const rows = invoices.filter(active[2]);
  return `
    ${viewHead("Accounts receivable", "Invoices", "Sorted by due date. Rows show how late each one is and how much is already paid.", `<button class="btn btn-mint" data-goto="new">${icon("plus")}New invoice</button>`)}
    <div class="stagger stack">
      <div class="seg" role="tablist" aria-label="Filter invoices">
        ${FILTERS.map(([key, label, test]) => `<button role="tab" aria-selected="${key === active[0]}" class="seg-btn ${key === active[0] ? "is-active" : ""}" data-filter="${key}">${label} <span class="muted">${invoices.filter(test).length}</span></button>`).join("")}
      </div>
      <section class="card">${invoiceRows(rows)}</section>
    </div>`;
}

/* ---------- Calls ---------- */
function renderCalls() {
  return `
    ${viewHead("Human in the loop", "Owner calls", "When an email won't do, the agent hands it to you with the reason and the context.")}
    <div class="stagger"><section class="card"><div class="card-b" style="padding-top:20px">${renderCallList()}</div></section></div>`;
}

/* ---------- Outbox ---------- */
function renderOutbox() {
  const box = state.data.outbox;
  return `
    ${viewHead("Demo outbox · nothing leaves this machine", "Outbox", "Every reminder the agent wrote, newest first.", `<button class="btn btn-mint" data-action="run">${icon("bolt")}Run today's reminders</button>`)}
    ${box.length ? `<div class="mails stagger">${box.map((message, i) => `
      <article class="card mail" data-mail="${i}">
        <div class="meta"><span class="pill mint"><i></i>${escapeHtml(message.provider)}</span><span>${escapeHtml(message.to_addr)}</span></div>
        <h3>${escapeHtml(message.subject)}</h3>
        <pre>${escapeHtml(message.body)}</pre>
        <button class="more" data-expand="${i}">Read full email</button>
      </article>`).join("")}</div>`
      : `<section class="card">${emptyState("No emails logged yet", "Run today's reminders and the agent writes one for every invoice that is due.")}</section>`}`;
}

/* ---------- New ---------- */
function renderNew() {
  return `
    ${viewHead("Add to the desk", "New invoice", "Create one by hand or paste a CSV. The agent picks it up on the next reminder run.")}
    <div class="grid-even stagger">
      <form id="invoice-form" class="card" novalidate>
        <div class="card-h"><h2>Create invoice</h2></div>
        <div class="card-b" style="display:grid;gap:14px">
          <label class="field">Client name<input name="client" required class="input" placeholder="Jordan Reyes" autocomplete="off" /></label>
          <label class="field">Client email<input name="email" type="email" required class="input" placeholder="jordan@example.com" /></label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <label class="field">Amount (USD)<input name="amount" required inputmode="decimal" class="input" placeholder="4,800" /></label>
            <label class="field">Due date<input name="dueDate" type="date" required class="input" /></label>
          </div>
          <label class="field">Job or project<input name="job" required class="input" placeholder="Kitchen remodel, final draw" /></label>
          <label class="field">Payment link <span class="muted" style="font-weight:500">optional, https</span><input name="paymentLink" class="input" placeholder="https://pay.example.com/inv" /></label>
          <label class="check"><input type="checkbox" name="sent" />Mark as sent</label>
          <div><button class="btn btn-mint" type="submit">${icon("check")}Save invoice</button></div>
        </div>
      </form>
      <form id="import-form" class="card" novalidate>
        <div class="card-h"><h2>Import CSV</h2><span class="pill outline">client, email, amount, due_date, job</span></div>
        <div class="card-b" style="display:grid;gap:14px">
          <textarea name="csv" rows="10" class="textarea" style="min-height:236px" placeholder="client,email,amount,due_date,job"></textarea>
          <div><button class="btn" type="submit">${icon("upload")}Import invoices</button></div>
        </div>
      </form>
    </div>`;
}

/* ---------- Render ---------- */
function render(animate = true) {
  document.getElementById("view-title").textContent = titles[state.view];
  document.title = `${titles[state.view]} · Cedar & Oak Collections`;
  document.querySelectorAll(".nav-btn, .tabbar button").forEach((button) => {
    const on = button.dataset.view === state.view;
    button.classList.toggle("is-active", on);
    if (on) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const overdue = state.data.invoices.filter((i) => i.status === "overdue" || i.status === "partial").length;
  const setCount = (key, n) => document.querySelectorAll(`[data-count="${key}"]`).forEach((el) => { el.textContent = n ? String(n) : ""; });
  setCount("overdue", overdue);
  setCount("calls", state.data.tasks.length);
  if (state.data.company) document.getElementById("company-name").textContent = String(state.data.company).replace(/ Remodeling$/i, "");

  const view = document.getElementById("view");
  const renderers = { dashboard: renderDashboard, invoices: renderInvoices, calls: renderCalls, outbox: renderOutbox, new: renderNew };
  view.innerHTML = renderers[state.view]();
  if (animate) { view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter"); }
  roll(view);
  requestAnimationFrame(() => {
    view.querySelectorAll(".filled-target").forEach((el) => el.classList.add("filled"));
    view.querySelector(".gauge")?.classList.add("on");
  });
}

function go(view) {
  if (!titles[view]) return;
  state.view = view;
  if (state.data) render();
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
}

/* ---------- Drawer ---------- */
let lastFocus = null;
function closeDrawer() {
  document.getElementById("drawer").classList.remove("open");
  document.getElementById("scrim").classList.remove("open");
  lastFocus?.focus?.();
}

async function openInvoice(id) {
  const drawer = document.getElementById("drawer");
  if (!drawer.classList.contains("open")) lastFocus = document.activeElement;
  const detail = await api(`/api/invoices/${id}`);
  state.selected = detail;
  const invoice = detail.invoice;
  const pay = safeHttpUrl(invoice.payment_link);
  const age = ageTone(invoice);
  const share = paidShare(invoice);
  drawer.innerHTML = `
    <div class="drawer-h">
      <div style="flex:1;min-width:0">
        <p class="label">${escapeHtml(invoice.number)} · ${escapeHtml(invoice.job)}</p>
        <h2 id="drawer-title">${escapeHtml(invoice.client_name)}</h2>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${statusPill(invoice.status)}${invoice.status !== "paid" && invoice.status !== "draft" ? `<span class="pill ${age.tone}">${escapeHtml(age.text)}</span>` : ""}</div>
      </div>
      <button id="close-drawer" class="btn btn-quiet btn-icon" aria-label="Close">${icon("close")}</button>
    </div>
    <div class="drawer-b">
      <div class="balance">
        <div class="row"><span class="label">Remaining</span><span class="label">due ${escapeHtml(invoice.due_date)}</span></div>
        <div class="row" style="margin-top:4px"><span class="num">${escapeHtml(money(invoice.remaining_cents))}</span><span class="muted">of ${escapeHtml(money(invoice.amount_cents))}</span></div>
        <div class="paidbar filled-target"><b style="--p:${share.toFixed(3)}"></b></div>
        <p class="muted" style="margin-top:10px;font-size:13px">${pay ? `${icon("link", 'width="14" height="14" style="display:inline;vertical-align:-2px"')} <a href="${escapeHtml(pay)}" target="_blank" rel="noreferrer" style="text-decoration:underline;color:var(--text-2)">${escapeHtml(pay)}</a>` : "No payment link"}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          ${invoice.status === "draft" ? `<button id="mark-sent" class="btn btn-mint btn-sm">${icon("mail")}Mark sent</button>` : ""}
          ${invoice.status !== "paid" ? `<button id="record-pay" class="btn btn-sm">${icon("check")}Record payment</button>` : ""}
        </div>
        <form id="pay-form" class="pay-form" hidden>
          <input name="amount" class="input" inputmode="decimal" placeholder="Amount in USD" aria-label="Payment amount in USD" required />
          <button class="btn btn-mint btn-sm" type="submit" style="height:42px">Save</button>
        </form>
      </div>
      <div>
        <p class="label" style="margin-bottom:10px">Reminder trail · ${detail.timeline.length}</p>
        <ol class="timeline">${detail.timeline.map((event, i) => `
          <li class="tl" style="animation-delay:${Math.min(i, 8) * 50}ms">
            <span class="k">${escapeHtml(String(event.kind).replace(/_/g, " "))}</span>
            <p class="t">${escapeHtml(event.title)}</p>
            <pre>${escapeHtml(event.body)}</pre>
          </li>`).join("") || `<li class="muted">No activity yet.</li>`}</ol>
      </div>
      <div>
        <p class="label">Client reply</p>
        <p class="muted" style="font-size:13.5px;margin-top:4px">Paste a reply or try a sample. Llama classifies the intent and drafts a response.</p>
        <div class="samples" style="margin-top:10px">
          <button class="sample sample-reply" data-reply="We already paid this invoice yesterday by ACH.">Paid</button>
          <button class="sample sample-reply" data-reply="Sorry for the delay. I will pay the remaining balance on Friday.">Promise</button>
          <button class="sample sample-reply" data-reply="This amount is wrong. We never signed that change order.">Dispute</button>
        </div>
        <textarea id="reply-box" rows="4" class="textarea" style="margin-top:10px" placeholder="Paste the client reply"></textarea>
        <button id="classify-reply" class="btn btn-mint" style="margin-top:10px">${icon("spark")}Classify reply</button>
        <div id="reply-result" style="margin-top:12px"></div>
      </div>
    </div>`;
  drawer.classList.add("open");
  document.getElementById("scrim").classList.add("open");
  requestAnimationFrame(() => drawer.querySelectorAll(".filled-target").forEach((el) => el.classList.add("filled")));
  window.setTimeout(() => document.getElementById("close-drawer")?.focus(), 60);
}

async function runReminders(button) {
  await busy(button, async () => {
    setStatus("Writing today's reminders with Llama…");
    const result = await api("/api/jobs/reminders", { method: "POST", body: "{}" });
    await load();
    state.view = "outbox";
    render();
    const sources = result.generated.map((item) => item.source);
    const llamaCount = sources.filter((source) => source === "workers-ai").length;
    setStatus(`Generated ${result.count} actions · ${llamaCount} written by Workers AI`);
    toast(`Generated ${result.count} actions.`);
  });
}

/* ---------- Events ---------- */
hydrateIcons();
document.getElementById("scrim").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.getElementById("drawer").classList.contains("open")) closeDrawer();
});

document.addEventListener("click", async (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const el = (selector) => target.closest(selector);
  try {
    const nav = el("[data-view]");
    if (nav) { go(nav.dataset.view); return; }
    const goto = el("[data-goto]");
    if (goto) { go(goto.dataset.goto); return; }
    const filter = el("[data-filter]");
    if (filter) { state.filter = filter.dataset.filter; render(false); return; }
    const expand = el("[data-expand]");
    if (expand) {
      const card = expand.closest(".mail");
      card.classList.toggle("open");
      expand.textContent = card.classList.contains("open") ? "Show less" : "Read full email";
      return;
    }
    const invoiceRow = el("[data-invoice]");
    if (invoiceRow) { await openInvoice(invoiceRow.dataset.invoice); return; }
    if (el("#close-drawer")) { closeDrawer(); return; }
    const runButton = el("#run-reminders, #run-reminders-mobile, [data-action='run']");
    if (runButton) { await runReminders(runButton); return; }
    const resetButton = el("#reset-demo");
    if (resetButton) {
      await busy(resetButton, async () => {
        await api("/api/demo/reset", { method: "POST", body: "{}" });
        closeDrawer();
        await load();
        toast("Sample data restored.");
      });
      return;
    }
    const taskButton = el("[data-task]");
    if (taskButton) {
      const id = taskButton.dataset.task;
      await busy(taskButton, async () => {
        await api(`/api/tasks/${id}/done`, { method: "POST", body: "{}" });
      });
      const row = document.getElementById(`task-${id}`);
      if (row && !reduceMotion) { row.classList.add("done"); await new Promise((r) => setTimeout(r, 280)); }
      await load();
      toast("Marked as called.");
      return;
    }
    const sample = el(".sample-reply");
    if (sample) { document.getElementById("reply-box").value = sample.dataset.reply || ""; return; }
    const classify = el("#classify-reply");
    if (classify && state.selected) {
      const reply = document.getElementById("reply-box").value;
      await busy(classify, async () => {
        setStatus("Classifying reply with Llama…");
        const result = await api(`/api/invoices/${state.selected.invoice.id}/reply`, {
          method: "POST",
          body: JSON.stringify({ reply }),
        });
        await load();
        await openInvoice(state.selected.invoice.id);
        document.getElementById("reply-result").innerHTML = `
          <div class="result">
            <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="pill mint"><i></i>${escapeHtml(result.classification.intent)}</span><span class="pill outline">${escapeHtml(result.classification.source)}</span></div>
            <p style="margin-top:10px">${escapeHtml(result.classification.summary)}</p>
            <pre>${escapeHtml(result.suggestedResponse)}</pre>
          </div>`;
        setStatus(`Reply classified as ${result.classification.intent} by ${result.classification.source}`);
      });
      return;
    }
    const markSent = el("#mark-sent");
    if (markSent && state.selected) {
      await busy(markSent, async () => {
        await api(`/api/invoices/${state.selected.invoice.id}/send`, { method: "POST", body: "{}" });
        await load();
        await openInvoice(state.selected.invoice.id);
        toast("Invoice marked as sent.");
      });
      return;
    }
    if (el("#record-pay") && state.selected) {
      const form = document.getElementById("pay-form");
      form.hidden = false;
      form.elements.amount.focus();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong";
    setStatus(message);
    toast(message, "error");
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const submit = form.querySelector("[type=submit]");
  try {
    if (form.id === "invoice-form") {
      const data = new FormData(form);
      await busy(submit, () => api("/api/invoices", {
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
      }));
      state.view = "invoices";
      state.filter = "all";
      await load();
      toast("Invoice saved.");
    }
    if (form.id === "import-form") {
      const data = new FormData(form);
      const result = await busy(submit, () => api("/api/invoices/import", {
        method: "POST",
        body: JSON.stringify({ csv: data.get("csv") }),
      }));
      setStatus(`Imported ${result.imported} invoices`);
      state.view = "invoices";
      state.filter = "all";
      await load();
      toast(`Imported ${result.imported} invoices.`);
    }
    if (form.id === "pay-form" && state.selected) {
      const amount = form.elements.amount.value;
      if (!amount) return;
      await busy(submit, () => api(`/api/invoices/${state.selected.invoice.id}/pay`, { method: "POST", body: JSON.stringify({ amount }) }));
      await load();
      await openInvoice(state.selected.invoice.id);
      toast("Payment recorded.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong";
    setStatus(message);
    toast(message, "error");
  }
});

load().catch((error) => {
  setStatus(error.message);
  document.getElementById("view").innerHTML = `
    <div class="error-card" role="alert">
      <p style="font-weight:700">Couldn't load the collections desk</p>
      <p class="muted">${escapeHtml(error.message)}</p>
      <button class="btn" onclick="location.reload()">${icon("reset")}Try again</button>
    </div>`;
});
