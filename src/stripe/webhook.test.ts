import { describe, expect, it } from "vitest";
import {
  handleStripeWebhook,
  hmacSha256Hex,
  parseDonationEvent,
  verifyStripeSignature,
} from "./webhook";

const SECRET = "whsec_test_fixture_secret_not_real";
const NOW = 1_756_684_800; // fixed epoch; tests never read wall time

const FIXTURE_EVENT = {
  id: "evt_test_0001",
  type: "checkout.session.completed",
  created: NOW - 5,
  data: {
    object: {
      id: "cs_test_0001",
      object: "checkout.session",
      amount_total: 2500,
      currency: "eur",
      metadata: { donation_id: "don_2026_000042" },
    },
  },
};

const PAYLOAD = JSON.stringify(FIXTURE_EVENT);

async function signedHeader(
  payload: string,
  timestamp: number,
  secret = SECRET,
): Promise<string> {
  const signature = await hmacSha256Hex(secret, `${timestamp}.${payload}`);
  return `t=${timestamp},v1=${signature}`;
}

describe("verifyStripeSignature", () => {
  it("accepts a payload signed with the webhook secret", async () => {
    const result = await verifyStripeSignature({
      payload: PAYLOAD,
      signatureHeader: await signedHeader(PAYLOAD, NOW - 5),
      secret: SECRET,
      nowEpochSeconds: NOW,
    });
    expect(result).toEqual({ ok: true });
  });

  it("rejects a tampered payload", async () => {
    const header = await signedHeader(PAYLOAD, NOW - 5);
    const tampered = PAYLOAD.replace("2500", "9999999");
    const result = await verifyStripeSignature({
      payload: tampered,
      signatureHeader: header,
      secret: SECRET,
      nowEpochSeconds: NOW,
    });
    expect(result).toEqual({ ok: false, reason: "signature_mismatch" });
  });

  it("rejects a signature made with a different secret", async () => {
    const result = await verifyStripeSignature({
      payload: PAYLOAD,
      signatureHeader: await signedHeader(PAYLOAD, NOW - 5, "whsec_other"),
      secret: SECRET,
      nowEpochSeconds: NOW,
    });
    expect(result).toEqual({ ok: false, reason: "signature_mismatch" });
  });

  it("rejects a missing header", async () => {
    const result = await verifyStripeSignature({
      payload: PAYLOAD,
      signatureHeader: null,
      secret: SECRET,
      nowEpochSeconds: NOW,
    });
    expect(result).toEqual({ ok: false, reason: "missing_header" });
  });

  it("rejects a malformed header", async () => {
    const result = await verifyStripeSignature({
      payload: PAYLOAD,
      signatureHeader: "v1=nothex,t=abc",
      secret: SECRET,
      nowEpochSeconds: NOW,
    });
    expect(result).toEqual({ ok: false, reason: "malformed_header" });
  });

  it("rejects a stale timestamp outside the tolerance window", async () => {
    const staleTimestamp = NOW - 3600;
    const result = await verifyStripeSignature({
      payload: PAYLOAD,
      signatureHeader: await signedHeader(PAYLOAD, staleTimestamp),
      secret: SECRET,
      toleranceSeconds: 300,
      nowEpochSeconds: NOW,
    });
    expect(result).toEqual({ ok: false, reason: "timestamp_out_of_tolerance" });
  });
});

describe("parseDonationEvent", () => {
  it("maps checkout.session.completed to a typed DonationEvent", () => {
    const result = parseDonationEvent(PAYLOAD);
    expect(result).toEqual({
      ok: true,
      event: {
        donationId: "don_2026_000042",
        stripeSessionId: "cs_test_0001",
        amountMinor: 2500,
        currency: "eur",
        occurredAt: new Date((NOW - 5) * 1000).toISOString(),
      },
    });
  });

  it("reports other event types as unsupported", () => {
    const other = JSON.stringify({ ...FIXTURE_EVENT, type: "invoice.paid" });
    expect(parseDonationEvent(other)).toEqual({
      ok: false,
      reason: "unsupported_event_type",
    });
  });

  it("reports a session without donation metadata as malformed", () => {
    const noMetadata = JSON.stringify({
      ...FIXTURE_EVENT,
      data: {
        object: { ...FIXTURE_EVENT.data.object, metadata: {} },
      },
    });
    expect(parseDonationEvent(noMetadata)).toEqual({
      ok: false,
      reason: "malformed_payload",
    });
  });

  it("reports non-JSON bodies as malformed", () => {
    expect(parseDonationEvent("not json")).toEqual({
      ok: false,
      reason: "malformed_payload",
    });
  });
});

describe("handleStripeWebhook", () => {
  it("verifies then parses in one pass", async () => {
    const result = await handleStripeWebhook({
      payload: PAYLOAD,
      signatureHeader: await signedHeader(PAYLOAD, NOW - 5),
      secret: SECRET,
      nowEpochSeconds: NOW,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.event.donationId).toBe("don_2026_000042");
    }
  });

  it("never parses an unverified payload", async () => {
    const result = await handleStripeWebhook({
      payload: PAYLOAD,
      signatureHeader: "t=1,v1=" + "0".repeat(64),
      secret: SECRET,
      nowEpochSeconds: NOW,
      toleranceSeconds: Number.MAX_SAFE_INTEGER,
    });
    expect(result).toEqual({ ok: false, reason: "signature_mismatch" });
  });
});
