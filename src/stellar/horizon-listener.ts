/**
 * Horizon payment listener — independent on-chain confirmation.
 *
 * Grows into: Deliverable 2 (Stellar transaction layer + donation
 * traceability ledger: this stream is the ledger's on-chain input) and
 * Deliverable 4 (public traceability pages: the same records rendered
 * publicly with Stellar Expert links).
 *
 * Role in the architecture: this listener is OUR read of the public ledger,
 * deliberately independent of any partner's API. Every wallet in the target
 * architecture is a native Stellar account and every Foundation → organizer
 * transfer a native Stellar payment we construct and submit ourselves
 * (memo = donationId), so everything this listener traces is public-ledger
 * truth by construction; the fiat-edge legs (on-ramp delivery) are
 * additionally correlated through the edge provider's transfer records.
 *
 * Structure: `mapPaymentRecord` is a pure function tested offline against
 * fixture Horizon records; `createHorizonListener` wires it to a live
 * Horizon payment stream via @stellar/stellar-sdk. Nothing here submits
 * transactions or moves funds.
 */

import { Horizon } from "@stellar/stellar-sdk";
import { decodeDonationMemo } from "./memo";

/** An asset we trace donations in, identified by code AND issuer. */
export interface TrackedAsset {
  code: "EURC" | "USDC";
  issuer: string;
}

/**
 * Structural subset of a Horizon payment-operation record. The stream is
 * opened with `join=transactions`; the SDK surfaces the joined transaction
 * under `transaction_attr` (the plain `transaction` key on a parsed record
 * is a lazy fetch function — Horizon never puts `memo` on the operation
 * itself). Kept structural so tests can use plain fixture objects.
 */
export interface HorizonPaymentRecord {
  id: string;
  type: string;
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  from: string;
  to: string;
  amount: string;
  created_at: string;
  transaction_hash: string;
  transaction_attr?: {
    memo?: string;
    memo_type?: string;
  };
}

export type StellarNetwork = "testnet" | "public";

/** A payment on the public ledger, bound (where possible) to a donation. */
export interface TracedPayment {
  /** Decoded from an `oc:<donationId>` text memo; null when the payment
   *  carries no such memo (e.g. on-ramp delivery legs constructed by the
   *  fiat-edge provider — correlated through its transfer records instead). */
  donationId: string | null;
  asset: TrackedAsset;
  from: string;
  to: string;
  /** Decimal string as Horizon reports it; never parsed to float. */
  amount: string;
  transactionHash: string;
  createdAt: string;
  /** Deep link making this hop publicly verifiable. */
  stellarExpertUrl: string;
}

/** Payment-shaped operations that deliver value in the destination asset. */
const PAYMENT_OPERATION_TYPES = new Set([
  "payment",
  "path_payment_strict_receive",
  "path_payment_strict_send",
]);

export function stellarExpertTxUrl(
  network: StellarNetwork,
  transactionHash: string,
): string {
  return `https://stellar.expert/explorer/${network}/tx/${transactionHash}`;
}

/**
 * Maps a Horizon payment record to a `TracedPayment`, or null when the
 * record is not a payment in one of our tracked assets. Issuer is checked,
 * not just code — an unrelated asset named "EURC" must not pass.
 */
export function mapPaymentRecord(
  record: HorizonPaymentRecord,
  trackedAssets: readonly TrackedAsset[],
  network: StellarNetwork,
): TracedPayment | null {
  if (!PAYMENT_OPERATION_TYPES.has(record.type)) return null;
  if (
    record.asset_type !== "credit_alphanum4" &&
    record.asset_type !== "credit_alphanum12"
  ) {
    // Excludes native XLM and anything else we do not settle donations in.
    return null;
  }
  const asset = trackedAssets.find(
    (tracked) =>
      tracked.code === record.asset_code &&
      tracked.issuer === record.asset_issuer,
  );
  if (asset === undefined) return null;

  let donationId: string | null = null;
  const tx = record.transaction_attr;
  if (tx?.memo_type === "text" && tx.memo !== undefined) {
    const decoded = decodeDonationMemo(tx.memo);
    if (decoded.ok) donationId = decoded.donationId;
  }

  return {
    donationId,
    asset,
    from: record.from,
    to: record.to,
    amount: record.amount,
    transactionHash: record.transaction_hash,
    createdAt: record.created_at,
    stellarExpertUrl: stellarExpertTxUrl(network, record.transaction_hash),
  };
}

export interface HorizonListenerConfig {
  /** From HORIZON_URL, e.g. https://horizon-testnet.stellar.org */
  horizonUrl: string;
  /** Account whose incoming payments we confirm (Foundation wallet first). */
  account: string;
  trackedAssets: readonly TrackedAsset[];
  network: StellarNetwork;
  onPayment: (payment: TracedPayment) => void;
  onError?: (error: unknown) => void;
}

export interface HorizonListener {
  /** Opens the stream from the current ledger tip. Returns a stop function. */
  start(): () => void;
}

/**
 * Stream-facing handlers, extracted so the per-record path is testable
 * offline: tests feed fixture records straight into `onmessage`, no network.
 */
export function createStreamHandlers(config: HorizonListenerConfig): {
  onmessage: (record: unknown) => void;
  onerror: (error: unknown) => void;
} {
  return {
    onmessage: (record) => {
      const mapped = mapPaymentRecord(
        record as HorizonPaymentRecord,
        config.trackedAssets,
        config.network,
      );
      if (mapped !== null) config.onPayment(mapped);
    },
    onerror: (error) => config.onError?.(error),
  };
}

/**
 * Streams payments for one account from Horizon and emits `TracedPayment`s.
 * `join("transactions")` embeds each payment's transaction memo so the
 * donation binding happens in-stream, without a second request per payment.
 */
export function createHorizonListener(
  config: HorizonListenerConfig,
): HorizonListener {
  const server = new Horizon.Server(config.horizonUrl);
  const handlers = createStreamHandlers(config);
  return {
    start() {
      return server
        .payments()
        .forAccount(config.account)
        .join("transactions")
        .cursor("now")
        .stream({
          onmessage: handlers.onmessage,
          onerror: handlers.onerror,
        });
    },
  };
}
