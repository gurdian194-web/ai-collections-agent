import { isIsoDate } from "./dates";
import { isReplyIntent, type ReplyIntent } from "./types";

export interface Classification {
  intent: ReplyIntent;
  promiseDate: string | null;
  summary: string;
}

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

export function extractDate(text: string, today: string): string | null {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso?.[1] && isIsoDate(iso[1])) return iso[1];

  const named = text.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(20\d{2}))?\b/i);
  if (named) {
    const month = MONTHS[named[1]!.toLowerCase()];
    const day = Number(named[2]);
    const year = named[3] ? Number(named[3]) : Number(today.slice(0, 4));
    if (month && day >= 1 && day <= 31) {
      const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (isIsoDate(candidate)) return candidate < today && !named[3] ? `${year + 1}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : candidate;
    }
  }

  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    const year = slash[3] ? Number(slash[3]) : Number(today.slice(0, 4));
    const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (isIsoDate(candidate)) return candidate;
  }

  if (/\bfriday\b/i.test(text)) return nextWeekday(today, 5);
  if (/\bmonday\b/i.test(text)) return nextWeekday(today, 1);
  if (/\bnext week\b/i.test(text)) return addDaysSafe(today, 7);
  return null;
}

function addDaysSafe(today: string, days: number): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nextWeekday(today: string, weekday: number): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  const delta = (weekday - date.getUTCDay() + 7) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function classifyReplyHeuristic(text: string, today: string): Classification {
  const body = text.toLowerCase();
  const promiseDate = extractDate(text, today);

  if (/\b(already paid|payment sent|i paid|we paid|paid in full|check is in the mail|ach went out|wired)\b/.test(body)) {
    return { intent: "paid", promiseDate: null, summary: "Client says the invoice is paid." };
  }
  if (/\b(dispute|wrong amount|amount is wrong|not our invoice|didn't authorize|did not authorize|overcharged|incorrect|never agreed|never signed)\b/.test(body)) {
    return { intent: "dispute", promiseDate: null, summary: "Client is disputing the invoice." };
  }
  if (/\b(partial|half|deposit|paid \$|sent \$|part of)\b/.test(body) && /\b(paid|sent|wired|zelle|check)\b/.test(body)) {
    return { intent: "partial", promiseDate, summary: "Client reports a partial payment." };
  }
  if (/\b(extension|more time|need until|can we push|delay the due)\b/.test(body)) {
    return { intent: "request_extension", promiseDate, summary: "Client asked for more time." };
  }
  if (/\b(will pay|we'll pay|i'll pay|promise|pay on|paying on|by friday|next week)\b/.test(body) || (promiseDate && /\bpay/.test(body))) {
    return { intent: "promise_to_pay", promiseDate, summary: "Client promised to pay." };
  }
  if (/\?/.test(text) || /\b(question|what is|can you|invoice copy|w-9|receipt)\b/.test(body)) {
    return { intent: "question", promiseDate: null, summary: "Client asked a question." };
  }
  return { intent: "question", promiseDate: null, summary: "Reply needs a human look; treated as a question." };
}

export function parseClassification(raw: string, fallback: Classification, today: string): Classification {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return fallback;
  try {
    const parsed = JSON.parse(match[0]) as { intent?: unknown; promiseDate?: unknown; summary?: unknown };
    const intent = typeof parsed.intent === "string" ? parsed.intent.trim() : "";
    if (!isReplyIntent(intent)) return fallback;
    const promiseDate = typeof parsed.promiseDate === "string" && isIsoDate(parsed.promiseDate)
      ? parsed.promiseDate
      : fallback.promiseDate ?? extractDate(raw, today);
    const summary = typeof parsed.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 240)
      : fallback.summary;
    return { intent, promiseDate: intent === "promise_to_pay" || intent === "request_extension" ? promiseDate : promiseDate, summary };
  } catch {
    return fallback;
  }
}
