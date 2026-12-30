import { describe, expect, it } from "vitest";
import { allowRequest, parseAmountToCents, requiredEmail, safePaymentLink } from "../src/security";

describe("request security", () => {
  it("accepts a normal client email and rejects junk", () => {
    expect(requiredEmail("Luis.Ortega@Example.com")).toBe("luis.ortega@example.com");
    expect(() => requiredEmail("not-an-email")).toThrow(/valid email/);
  });

  it("parses dollar amounts into cents", () => {
    expect(parseAmountToCents("2,150.50")).toBe(215050);
    expect(parseAmountToCents(84)).toBe(8400);
    expect(() => parseAmountToCents(0)).toThrow(/greater than zero/);
  });

  it("allows only https payment links", () => {
    expect(safePaymentLink("https://pay.cedarandoak.example/inv/co-1", "https://fallback.example")).toBe("https://pay.cedarandoak.example/inv/co-1");
    expect(() => safePaymentLink("http://evil.example", "https://fallback.example")).toThrow(/https/);
  });

  it("rate limits a noisy client", () => {
    const key = `test-${crypto.randomUUID()}`;
    expect(allowRequest(key, 2, 60_000, 1_000)).toBe(true);
    expect(allowRequest(key, 2, 60_000, 1_100)).toBe(true);
    expect(allowRequest(key, 2, 60_000, 1_200)).toBe(false);
  });
});
