const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function clip(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

export function requiredEmail(value: unknown): string {
  const email = clip(value, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error("Enter a valid email.");
  return email;
}

export function requiredDate(value: unknown): string {
  const date = clip(value, 10);
  if (!DATE_RE.test(date)) throw new Error("Enter a due date as YYYY-MM-DD.");
  return date;
}

export function parseAmountToCents(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value <= 0) throw new Error("Enter an amount greater than zero.");
    return Number.isInteger(value) && value >= 1000 ? value : Math.round(value * 100);
  }
  const raw = clip(value, 20).replace(/[$,]/g, "");
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter an amount greater than zero.");
  return Math.round(amount * 100);
}

export function safePaymentLink(value: unknown, fallback: string): string {
  const raw = clip(value, 300);
  if (!raw) return fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Payment link must be an https URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Payment link must be an https URL.");
  }
  return url.toString();
}

const hits = new Map<string, number[]>();

export function allowRequest(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [bucket, stamps] of hits) {
      if (stamps.every((stamp) => now - stamp >= windowMs)) hits.delete(bucket);
    }
  }
  return true;
}

export function clientKey(request: Request, fallback = "local"): string {
  return request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || fallback;
}
