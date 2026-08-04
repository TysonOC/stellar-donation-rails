import { describe, expect, it } from "vitest";
import {
  BRIDGE_SANDBOX_URL,
  configFromEnv,
  createBridgeClient,
} from "./client";

// Fixture destination address is a valid ed25519 strkey derived
// deterministically (seed = sha256("stellar-donation-rails fixture:
// <label>")); unfunded, regenerable, never a real account.
const VIRTUAL_ACCOUNT_FIXTURE = {
  id: "va_sandbox_0001",
  status: "activated",
  customer_id: "cust_foundation",
  source_deposit_instructions: { currency: "eur" },
  destination: {
    currency: "eurc",
    payment_rail: "stellar",
    address: "GBO3LSV3VB6ZUEMCXGE7XNXESX77WMWBZMQZX7A6RHH2HNI4KKZURJJS",
  },
};

const TRANSFER_FIXTURE = {
  id: "transfer_sandbox_0001",
  state: "payment_processed",
  amount: "25.0",
  currency: "eur",
  receipt: {
    destination_tx_hash:
      "92be0df818088be0338a2f847fd5383a215258166235fd5770b18a86620e54f7",
  },
};

interface RecordedRequest {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: unknown;
}

/** Records the request and replies with a canned response. Never hits a network. */
function mockFetch(
  status: number,
  responseBody: string,
): { fetchImpl: typeof fetch; requests: RecordedRequest[] } {
  const requests: RecordedRequest[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body:
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return new Response(responseBody, { status });
  }) as typeof fetch;
  return { fetchImpl, requests };
}

describe("configFromEnv", () => {
  it("reads the API key from an env record", () => {
    const result = configFromEnv({ BRIDGE_API_KEY: "sandbox-key" });
    expect(result).toEqual({ ok: true, value: { apiKey: "sandbox-key" } });
  });

  it("fails explicitly when the key is absent", () => {
    const result = configFromEnv({});
    expect(result.ok).toBe(false);
  });
});

describe("createVirtualAccount", () => {
  it("shapes the request and parses the response", async () => {
    const { fetchImpl, requests } = mockFetch(
      201,
      JSON.stringify(VIRTUAL_ACCOUNT_FIXTURE),
    );
    const client = createBridgeClient({ apiKey: "sandbox-key", fetchImpl });
    const result = await client.createVirtualAccount({
      customerId: "cust_foundation",
      sourceCurrency: "eur",
      destination: {
        currency: "eurc",
        paymentRail: "stellar",
        address: VIRTUAL_ACCOUNT_FIXTURE.destination.address,
      },
      idempotencyKey: "idem-0001",
    });

    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(request.url).toBe(
      `${BRIDGE_SANDBOX_URL}/v0/customers/cust_foundation/virtual_accounts`,
    );
    expect(request.method).toBe("POST");
    expect(request.headers["Api-Key"]).toBe("sandbox-key");
    expect(request.headers["Idempotency-Key"]).toBe("idem-0001");
    expect(request.body).toEqual({
      source: { currency: "eur" },
      destination: {
        currency: "eurc",
        payment_rail: "stellar",
        address: VIRTUAL_ACCOUNT_FIXTURE.destination.address,
      },
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: "va_sandbox_0001",
        status: "activated",
        sourceCurrency: "eur",
        destinationCurrency: "eurc",
        destinationAddress: VIRTUAL_ACCOUNT_FIXTURE.destination.address,
      },
    });
  });

  it("returns an http error result on non-2xx, without throwing", async () => {
    const { fetchImpl } = mockFetch(401, '{"message":"unauthorized"}');
    const client = createBridgeClient({ apiKey: "wrong-key", fetchImpl });
    const result = await client.createVirtualAccount({
      customerId: "cust_foundation",
      sourceCurrency: "eur",
      destination: {
        currency: "eurc",
        paymentRail: "stellar",
        address: VIRTUAL_ACCOUNT_FIXTURE.destination.address,
      },
      idempotencyKey: "idem-0002",
    });
    expect(result).toEqual({
      ok: false,
      error: { kind: "http", status: 401, body: '{"message":"unauthorized"}' },
    });
  });
});

describe("getTransferStatus", () => {
  it("parses a transfer fixture including the on-chain hash", async () => {
    const { fetchImpl, requests } = mockFetch(
      200,
      JSON.stringify(TRANSFER_FIXTURE),
    );
    const client = createBridgeClient({ apiKey: "sandbox-key", fetchImpl });
    const result = await client.getTransferStatus("transfer_sandbox_0001");

    expect(requests[0]!.url).toBe(
      `${BRIDGE_SANDBOX_URL}/v0/transfers/transfer_sandbox_0001`,
    );
    expect(requests[0]!.method).toBe("GET");
    expect(result).toEqual({
      ok: true,
      value: {
        id: "transfer_sandbox_0001",
        state: "payment_processed",
        amount: "25.0",
        currency: "eur",
        destinationTxHash: TRANSFER_FIXTURE.receipt.destination_tx_hash,
      },
    });
  });

  it("reports a missing on-chain hash as null, not undefined", async () => {
    const { receipt: _omitted, ...withoutReceipt } = TRANSFER_FIXTURE;
    const { fetchImpl } = mockFetch(200, JSON.stringify(withoutReceipt));
    const client = createBridgeClient({ apiKey: "sandbox-key", fetchImpl });
    const result = await client.getTransferStatus("transfer_sandbox_0001");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.destinationTxHash).toBeNull();
    }
  });

  it("returns a parse error for a response that is not valid JSON", async () => {
    const { fetchImpl } = mockFetch(200, "<html>gateway error</html>");
    const client = createBridgeClient({ apiKey: "sandbox-key", fetchImpl });
    const result = await client.getTransferStatus("transfer_sandbox_0001");
    expect(result).toEqual({
      ok: false,
      error: { kind: "parse", message: "response body is not valid JSON" },
    });
  });

  it("returns a parse error for JSON that misses required fields", async () => {
    const { fetchImpl } = mockFetch(200, '{"id":"transfer_sandbox_0001"}');
    const client = createBridgeClient({ apiKey: "sandbox-key", fetchImpl });
    const result = await client.getTransferStatus("transfer_sandbox_0001");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("parse");
    }
  });

  it("returns a network error when the transport rejects", async () => {
    const failingFetch = (async () => {
      throw new Error("socket hang up");
    }) as unknown as typeof fetch;
    const client = createBridgeClient({
      apiKey: "sandbox-key",
      fetchImpl: failingFetch,
    });
    const result = await client.getTransferStatus("transfer_sandbox_0001");
    expect(result).toEqual({
      ok: false,
      error: { kind: "network", message: "socket hang up" },
    });
  });
});
