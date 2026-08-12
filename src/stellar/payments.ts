/**
 * Settled-payment reader — our own read of the public Stellar ledger.
 *
 * Grows into: Deliverable 3 (donation traceability: these records are the
 * ledger's on-chain input) and Deliverable 6 (public per-initiative
 * traceability pages: the same records rendered publicly with explorer
 * links).
 *
 * Role in the architecture: reading settled payments back off the network is
 * how OpenCharities confirms money movement, deliberately independent of any
 * partner's API. Every wallet is a native Stellar account and every
 * Foundation → organizer transfer is a native Stellar payment we construct
 * and submit ourselves, so what this module reads is public-ledger truth.
 *
 * Reconciliation is NOT done on-chain. Payments carry no OpenCharities
 * reference of any kind, and there is no memo convention anywhere in this
 * design. Every donation is reconciled to its on-chain payment in the
 * platform ledger (Deliverable 3), by matching the ramp partner's transfer
 * records (amount, currency, timing, transfer id, and the destination
 * transaction hash it reports) against the payment observed here. That keeps
 * the on-chain objects plain native payments and keeps the correlation where
 * it can be audited: our records, next to the partner's.
 *
 * Implementation note: the network read is a Horizon payments stream via
 * @stellar/stellar-sdk. That is a transport choice, not an architectural one
 * — `mapPaymentRecord` is a pure function tested offline against fixture
 * records, and nothing here submits transactions or moves funds.
 */

import { Horizon } from "@stellar/stellar-sdk";

/** An asset we settle donations in, identified by code AND issuer. */
export interface TrackedAsset {
  code: "EURC" | "USDC";
  issuer: string;
}

/**
 * Structural subset of a payment-operation record as the network API reports
 * it. Kept structural so tests can use plain fixture objects.
 */
export interface StellarPaymentRecord {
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
}

export type StellarNetwork = "testnet" | "public";

/** A settled payment on the public ledger. */
export interface SettledPayment {
  /** Operation id — the idempotency key for ledger ingestion. */
  operationId: string;
  asset: TrackedAsset;
  from: string;
  to: string;
  /** Decimal string exactly as the network reports it; never parsed to float. */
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
 * Maps a payment record to a `SettledPayment`, or null when the record is not
 * a payment in one of our tracked assets. Issuer is checked, not just code —
 * an unrelated asset named "EURC" must not pass.
 */
export function mapPaymentRecord(
  record: StellarPaymentRecord,
  trackedAssets: readonly TrackedAsset[],
  network: StellarNetwork,
): SettledPayment | null {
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

  return {
    operationId: record.id,
    asset,
    from: record.from,
    to: record.to,
    amount: record.amount,
    transactionHash: record.transaction_hash,
    createdAt: record.created_at,
    stellarExpertUrl: stellarExpertTxUrl(network, record.transaction_hash),
  };
}

export interface PaymentReaderConfig {
  /** Network API endpoint, from HORIZON_URL. */
  horizonUrl: string;
  /** Account whose payments we read (the Foundation's wallet first). */
  account: string;
  trackedAssets: readonly TrackedAsset[];
  network: StellarNetwork;
  onPayment: (payment: SettledPayment) => void;
  onError?: (error: unknown) => void;
}

export interface PaymentReader {
  /** Opens the stream from the current ledger tip. Returns a stop function. */
  start(): () => void;
}

/**
 * Stream-facing handlers, extracted so the per-record path is testable
 * offline: tests feed fixture records straight into `onmessage`, no network.
 */
export function createStreamHandlers(config: PaymentReaderConfig): {
  onmessage: (record: unknown) => void;
  onerror: (error: unknown) => void;
} {
  return {
    onmessage: (record) => {
      const mapped = mapPaymentRecord(
        record as StellarPaymentRecord,
        config.trackedAssets,
        config.network,
      );
      if (mapped !== null) config.onPayment(mapped);
    },
    onerror: (error) => config.onError?.(error),
  };
}

/**
 * Streams payments for one account and emits `SettledPayment`s. Durable
 * cursor persistence — resuming from the last processed paging token after a
 * restart rather than replaying or skipping — lands with D3.
 */
export function createPaymentReader(
  config: PaymentReaderConfig,
): PaymentReader {
  const server = new Horizon.Server(config.horizonUrl);
  const handlers = createStreamHandlers(config);
  return {
    start() {
      return server
        .payments()
        .forAccount(config.account)
        .cursor("now")
        .stream({
          onmessage: handlers.onmessage,
          onerror: handlers.onerror,
        });
    },
  };
}
