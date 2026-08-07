/**
 * Donation memo convention — `oc:<donationId>` in a Stellar text memo.
 *
 * Grows into: Deliverable 2 (Stellar transaction layer + donation
 * traceability ledger) and Deliverable 4 (public traceability pages). The
 * memo binds a donation record to its on-chain transaction — every
 * Foundation → organizer payment we construct carries one — so this codec
 * is deliberately strict:
 *
 * - Stellar text memos hold at most 28 BYTES (not characters). Encoding is
 *   guarded on UTF-8 byte length, so multi-byte identifiers cannot silently
 *   produce a memo the network would reject.
 * - Decoding never guesses: anything that is not exactly `oc:<non-empty id>`
 *   within the byte limit is reported as such, not coerced.
 *
 * This convention is partner-independent. It applies to every transaction
 * we construct and submit ourselves (all wallet-to-wallet payments);
 * payments that arrive without an `oc:` memo — e.g. the on-ramp delivery
 * leg constructed by the fiat-edge provider — are correlated through that
 * provider's transfer records instead (see ARCHITECTURE.md).
 */

export const MEMO_PREFIX = "oc:";

/** Stellar protocol limit for MEMO_TEXT, in bytes. */
export const STELLAR_TEXT_MEMO_MAX_BYTES = 28;

/** Longest donation id that fits: 28 bytes minus the 3-byte `oc:` prefix. */
export const MAX_DONATION_ID_BYTES =
  STELLAR_TEXT_MEMO_MAX_BYTES - MEMO_PREFIX.length;

export type EncodeMemoResult =
  | { ok: true; memo: string }
  | {
      ok: false;
      reason: "empty_donation_id" | "memo_too_long";
      /** UTF-8 byte length of the would-be memo, for the too-long case. */
      byteLength?: number;
    };

export type DecodeMemoResult =
  | { ok: true; donationId: string }
  | {
      ok: false;
      reason: "not_oc_memo" | "empty_donation_id" | "memo_too_long";
    };

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** Encodes a donation id into an `oc:` text memo, guarding the 28-byte limit. */
export function encodeDonationMemo(donationId: string): EncodeMemoResult {
  if (donationId === "") {
    return { ok: false, reason: "empty_donation_id" };
  }
  const memo = `${MEMO_PREFIX}${donationId}`;
  const byteLength = utf8ByteLength(memo);
  if (byteLength > STELLAR_TEXT_MEMO_MAX_BYTES) {
    return { ok: false, reason: "memo_too_long", byteLength };
  }
  return { ok: true, memo };
}

/** Decodes an `oc:` text memo back into a donation id. Strict; no coercion. */
export function decodeDonationMemo(memoText: string): DecodeMemoResult {
  if (utf8ByteLength(memoText) > STELLAR_TEXT_MEMO_MAX_BYTES) {
    return { ok: false, reason: "memo_too_long" };
  }
  if (!memoText.startsWith(MEMO_PREFIX)) {
    return { ok: false, reason: "not_oc_memo" };
  }
  const donationId = memoText.slice(MEMO_PREFIX.length);
  if (donationId === "") {
    return { ok: false, reason: "empty_donation_id" };
  }
  return { ok: true, donationId };
}
