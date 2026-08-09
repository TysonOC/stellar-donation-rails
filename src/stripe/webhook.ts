/**
 * Stripe webhook intake — signature verification + event parsing.
 *
 * Grows into: Deliverable 1 (fiat donation rail: checkout → stablecoin on
 * Stellar, delivered into the Foundation's own non-custodial Stellar wallet).
 * This stub is the webhook edge of that deliverable:
 * it verifies Stripe's `Stripe-Signature` header and turns a
 * `checkout.session.completed` payload into a typed `DonationEvent`.
 *
 * Deliberately implemented without the Stripe SDK: verification is plain
 * HMAC-SHA256 over `${timestamp}.${rawBody}` per Stripe's documented scheme,
 * so the repo's dependency surface stays at three packages. No network calls;
 * secret and clock are injected, which is also what makes it testable offline.
 */

export interface DonationEvent {
  /** Our donation identifier, carried in checkout-session metadata. */
  donationId: string;
  stripeSessionId: string;
  /** Amount in the currency's minor unit (eurocents), as Stripe reports it. */
  amountMinor: number;
  /** ISO 4217 lowercase currency code as Stripe reports it, e.g. "eur". */
  currency: string;
  /** ISO-8601 timestamp derived from the Stripe event's `created` field. */
  occurredAt: string;
}

export type WebhookFailure =
  | "missing_header"
  | "malformed_header"
  | "signature_mismatch"
  | "timestamp_out_of_tolerance"
  | "unsupported_event_type"
  | "malformed_payload";

export type WebhookResult =
  | { ok: true; event: DonationEvent }
  | { ok: false; reason: WebhookFailure };

export interface VerifyOptions {
  /** Raw request body, exactly as received (signature covers the raw bytes). */
  payload: string;
  /** Value of the `Stripe-Signature` header. */
  signatureHeader: string | null | undefined;
  /** Webhook signing secret (`whsec_...`) from STRIPE_WEBHOOK_SECRET. */
  secret: string;
  /** Max allowed age of the signed timestamp. Stripe's default is 300s. */
  toleranceSeconds?: number;
  /** Injected clock (epoch seconds) so tests never depend on wall time. */
  nowEpochSeconds?: number;
}

interface ParsedSignatureHeader {
  timestamp: number;
  v1Signatures: string[];
}

/** Parses `t=<epoch>,v1=<hex>[,v1=<hex>,v0=...]`. Returns null if malformed. */
export function parseSignatureHeader(
  header: string,
): ParsedSignatureHeader | null {
  let timestamp: number | null = null;
  const v1Signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) return null;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed <= 0) return null;
      timestamp = parsed;
    } else if (key === "v1") {
      if (!/^[0-9a-f]{64}$/.test(value)) return null;
      v1Signatures.push(value);
    }
    // Other keys (e.g. v0 from Stripe's legacy scheme) are ignored.
  }
  if (timestamp === null || v1Signatures.length === 0) return null;
  return { timestamp, v1Signatures };
}

/** HMAC-SHA256 over `message` with `secret`, hex-encoded. WebCrypto, no deps. */
export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  );
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Constant-time comparison of two equal-purpose hex digests. */
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export type VerificationResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "missing_header"
        | "malformed_header"
        | "signature_mismatch"
        | "timestamp_out_of_tolerance";
    };

/** Verifies a Stripe webhook signature. Pure of I/O; everything is injected. */
export async function verifyStripeSignature(
  options: VerifyOptions,
): Promise<VerificationResult> {
  const {
    payload,
    signatureHeader,
    secret,
    toleranceSeconds = 300,
    nowEpochSeconds = Math.floor(Date.now() / 1000),
  } = options;

  if (signatureHeader == null || signatureHeader === "") {
    return { ok: false, reason: "missing_header" };
  }
  const parsed = parseSignatureHeader(signatureHeader);
  if (parsed === null) {
    return { ok: false, reason: "malformed_header" };
  }
  // Stricter than stripe-node, which allows future timestamps: we reject
  // clock skew in both directions.
  if (Math.abs(nowEpochSeconds - parsed.timestamp) > toleranceSeconds) {
    return { ok: false, reason: "timestamp_out_of_tolerance" };
  }
  const expected = await hmacSha256Hex(
    secret,
    `${parsed.timestamp}.${payload}`,
  );
  const match = parsed.v1Signatures.some((candidate) =>
    timingSafeEqualHex(candidate, expected),
  );
  return match ? { ok: true } : { ok: false, reason: "signature_mismatch" };
}

/**
 * Parses a verified `checkout.session.completed` payload into a
 * `DonationEvent`. Any other event type is reported as unsupported — the
 * production handler will acknowledge-and-ignore those, EXCEPT the invoice
 * events carrying recurring charges (`invoice.paid` /
 * `invoice.payment_succeeded`): after the first charge, recurring payments
 * arrive as invoice events, not new checkout sessions — those land with D1.
 */
// The D1 handler will additionally pin `session.object === "checkout.session"`
// and check `livemode`.
export function parseDonationEvent(payload: string): WebhookResult {
  let body: unknown;
  try {
    body = JSON.parse(payload);
  } catch {
    return { ok: false, reason: "malformed_payload" };
  }
  if (typeof body !== "object" || body === null) {
    return { ok: false, reason: "malformed_payload" };
  }
  const event = body as Record<string, unknown>;
  if (event["type"] !== "checkout.session.completed") {
    return { ok: false, reason: "unsupported_event_type" };
  }
  const created = event["created"];
  const data = event["data"];
  if (typeof created !== "number" || typeof data !== "object" || data === null) {
    return { ok: false, reason: "malformed_payload" };
  }
  const session = (data as Record<string, unknown>)["object"];
  if (typeof session !== "object" || session === null) {
    return { ok: false, reason: "malformed_payload" };
  }
  const s = session as Record<string, unknown>;
  const metadata = s["metadata"];
  const donationId =
    typeof metadata === "object" && metadata !== null
      ? (metadata as Record<string, unknown>)["donation_id"]
      : undefined;
  const sessionId = s["id"];
  const amountTotal = s["amount_total"];
  const currency = s["currency"];
  if (
    typeof donationId !== "string" ||
    donationId === "" ||
    typeof sessionId !== "string" ||
    typeof amountTotal !== "number" ||
    typeof currency !== "string"
  ) {
    return { ok: false, reason: "malformed_payload" };
  }
  return {
    ok: true,
    event: {
      donationId,
      stripeSessionId: sessionId,
      amountMinor: amountTotal,
      currency,
      occurredAt: new Date(created * 1000).toISOString(),
    },
  };
}

/** Verify, then parse. The single entry point the D1 handler will grow from. */
export async function handleStripeWebhook(
  options: VerifyOptions,
): Promise<WebhookResult> {
  const verification = await verifyStripeSignature(options);
  if (!verification.ok) {
    return { ok: false, reason: verification.reason };
  }
  return parseDonationEvent(options.payload);
}
