/**
 * Bridge API client — typed request/response layer for the two calls the
 * on-ramp needs first: create a virtual account, read a transfer's status.
 *
 * Bridge's role is deliberately narrow: the two FIAT EDGES only, on- and
 * off-ramp, under its dual MiCAR CASP + EMI licences. Custody is NOT Bridge:
 * Bridge custody does not currently support Stellar assets, which is why
 * converted funds settle directly into the organization's own non-custodial
 * wallet, created and owned by the organization itself (src/privy/). Bridge
 * converts and pays out to an external Stellar address it does not control.
 * Both points are confirmed with Bridge in writing (Aug 2026), as is the
 * on-ramp mechanism.
 *
 * Grows into: Deliverable 1 (on-ramp: the organization's own virtual account
 * receives settled fiat and auto-converts to a stablecoin delivered to its
 * own non-custodial Stellar wallet), Deliverable 2 (the manual end-to-end
 * demonstration, including a hand-run off-ramp back to fiat) and Deliverable
 * 5 (the integrated disbursement and off-ramp flow: stablecoin out of the
 * organizer's own wallet into local fiat — one flow for every currency and
 * region Bridge supports, and not confirmed in writing yet).
 *
 * Design constraints, stated so reviewers can hold us to them:
 * - Plain `fetch`, injected — tests run offline against fixture JSON and can
 *   never reach Bridge. The base URL is explicit per environment, so no build
 *   talks to production without being configured to.
 * - Every call returns a discriminated-union `BridgeResult`; nothing throws
 *   strings and no failure mode is stringly-typed.
 * - No money movement is implemented or simulated here.
 */

export type BridgeError =
  | { kind: "http"; status: number; body: string }
  | { kind: "network"; message: string }
  | { kind: "parse"; message: string }
  | { kind: "config"; message: string };

export type BridgeResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: BridgeError };

/** Subset of Bridge's virtual-account resource that the on-ramp consumes. */
export interface VirtualAccount {
  id: string;
  status: string;
  /** Fiat currency of the deposit instructions (source_deposit_instructions.currency). */
  sourceCurrency: string;
  destinationCurrency: string;
  /** Stellar address funds convert into, when Bridge reports one. */
  destinationAddress: string | null;
}

/** Transfer states Bridge documents; open-ended so undocumented states parse. */
export type BridgeTransferState =
  | "awaiting_funds"
  | "in_review"
  | "funds_received"
  | "payment_submitted"
  | "payment_processed"
  | "canceled"
  | "undeliverable"
  | "returned"
  | "refund_in_flight"
  | "refund_failed"
  | "refunded"
  | (string & {});

/** Subset of Bridge's transfer resource that the traceability ledger consumes. */
export interface TransferStatus {
  id: string;
  state: BridgeTransferState;
  amount: string;
  /** Fiat currency of `amount` (Bridge reports the fiat enum: eur, usd, ...). */
  currency: string;
  /** On-chain hash of the destination leg (`receipt.destination_tx_hash`),
   *  when Bridge reports one for this transfer. */
  destinationTxHash: string | null;
}

export interface CreateVirtualAccountParams {
  customerId: string;
  sourceCurrency: "eur" | "usd";
  destination: {
    currency: "eurc" | "usdc";
    paymentRail: "stellar";
    address: string;
  };
  /** Caller-supplied idempotency key; retries must not create duplicates. */
  idempotencyKey: string;
}

export interface BridgeClientConfig {
  /** From BRIDGE_API_KEY. Never hardcoded, never logged. */
  apiKey: string;
  /** Defaults to the Bridge sandbox for local development. The production
   *  URL is configured explicitly and is in use from D1, whose aim is to have
   *  donations landing on Stellar mainnet as early as possible in tranche 1. */
  baseUrl?: string;
  /** Injected transport; defaults to global fetch. Tests pass a mock. */
  fetchImpl?: typeof fetch;
}

export const BRIDGE_SANDBOX_URL = "https://api.sandbox.bridge.xyz";

/**
 * Builds a config from an environment record. The caller passes
 * `process.env`; taking a record instead of reading globals keeps this
 * module free of runtime-specific types and trivially testable.
 */
export function configFromEnv(
  env: Record<string, string | undefined>,
): BridgeResult<BridgeClientConfig> {
  const apiKey = env["BRIDGE_API_KEY"];
  if (apiKey === undefined || apiKey === "") {
    return {
      ok: false,
      error: { kind: "config", message: "BRIDGE_API_KEY is not set" },
    };
  }
  return { ok: true, value: { apiKey } };
}

export interface BridgeClient {
  createVirtualAccount(
    params: CreateVirtualAccountParams,
  ): Promise<BridgeResult<VirtualAccount>>;
  getTransferStatus(transferId: string): Promise<BridgeResult<TransferStatus>>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parseVirtualAccount(body: unknown): VirtualAccount | null {
  const record = asRecord(body);
  if (record === null) return null;
  const id = record["id"];
  const status = record["status"];
  const deposit = asRecord(record["source_deposit_instructions"]);
  const destination = asRecord(record["destination"]);
  if (
    typeof id !== "string" ||
    typeof status !== "string" ||
    deposit === null ||
    destination === null ||
    typeof deposit["currency"] !== "string" ||
    typeof destination["currency"] !== "string"
  ) {
    return null;
  }
  return {
    id,
    status,
    sourceCurrency: deposit["currency"],
    destinationCurrency: destination["currency"],
    destinationAddress: optionalString(destination["address"]),
  };
}

function parseTransferStatus(body: unknown): TransferStatus | null {
  const record = asRecord(body);
  if (record === null) return null;
  const id = record["id"];
  const state = record["state"];
  const amount = record["amount"];
  const currency = record["currency"];
  if (
    typeof id !== "string" ||
    typeof state !== "string" ||
    typeof amount !== "string" ||
    typeof currency !== "string"
  ) {
    return null;
  }
  const receipt = asRecord(record["receipt"]);
  return {
    id,
    state,
    amount,
    currency,
    destinationTxHash:
      receipt === null ? null : optionalString(receipt["destination_tx_hash"]),
  };
}

async function request<T>(
  config: BridgeClientConfig,
  method: "GET" | "POST",
  path: string,
  parse: (body: unknown) => T | null,
  init?: { body?: unknown; idempotencyKey?: string },
): Promise<BridgeResult<T>> {
  const fetchImpl = config.fetchImpl ?? fetch;
  const baseUrl = config.baseUrl ?? BRIDGE_SANDBOX_URL;
  const headers: Record<string, string> = {
    "Api-Key": config.apiKey,
    Accept: "application/json",
  };
  if (init?.idempotencyKey !== undefined) {
    headers["Idempotency-Key"] = init.idempotencyKey;
  }
  if (init?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers,
      ...(init?.body !== undefined
        ? { body: JSON.stringify(init.body) }
        : {}),
    });
  } catch (error) {
    return {
      ok: false,
      error: {
        kind: "network",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      error: {
        kind: "http",
        status: response.status,
        body: await response.text(),
      },
    };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return {
      ok: false,
      error: { kind: "parse", message: "response body is not valid JSON" },
    };
  }
  const parsed = parse(body);
  if (parsed === null) {
    return {
      ok: false,
      error: {
        kind: "parse",
        message: "response body does not match the expected resource shape",
      },
    };
  }
  return { ok: true, value: parsed };
}

export function createBridgeClient(config: BridgeClientConfig): BridgeClient {
  return {
    createVirtualAccount(params) {
      return request(
        config,
        "POST",
        `/v0/customers/${encodeURIComponent(params.customerId)}/virtual_accounts`,
        parseVirtualAccount,
        {
          idempotencyKey: params.idempotencyKey,
          body: {
            source: { currency: params.sourceCurrency },
            destination: {
              currency: params.destination.currency,
              payment_rail: params.destination.paymentRail,
              address: params.destination.address,
            },
          },
        },
      );
    },
    getTransferStatus(transferId) {
      return request(
        config,
        "GET",
        `/v0/transfers/${encodeURIComponent(transferId)}`,
        parseTransferStatus,
      );
    },
  };
}
