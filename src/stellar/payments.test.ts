import { describe, expect, it } from "vitest";
import {
  createPaymentReader,
  createStreamHandlers,
  mapPaymentRecord,
  stellarExpertTxUrl,
  type SettledPayment,
  type StellarPaymentRecord,
  type TrackedAsset,
} from "./payments";

// Published EURC/USDC issuer accounts on the test network, used here purely
// as fixture data.
const EURC: TrackedAsset = {
  code: "EURC",
  issuer: "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",
};
const USDC: TrackedAsset = {
  code: "USDC",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
};
const TRACKED = [EURC, USDC] as const;

// Fixture accounts are valid ed25519 strkeys derived deterministically
// (seed = sha256("stellar-donation-rails fixture: <label>")); unfunded,
// regenerable, never real accounts. The tx hash is fixture hex.
const PAYMENT_FIXTURE: StellarPaymentRecord = {
  id: "1234567890-1",
  type: "payment",
  asset_type: "credit_alphanum4",
  asset_code: "EURC",
  asset_issuer: EURC.issuer,
  from: "GCPDVPYGZ26GUVCS2T6576GBZDN2S3JXFZ4S5XIZYCD3RMO7MIFAEU5A",
  to: "GBO3LSV3VB6ZUEMCXGE7XNXESX77WMWBZMQZX7A6RHH2HNI4KKZURJJS",
  amount: "25.0000000",
  created_at: "2026-09-22T10:15:00Z",
  transaction_hash:
    "0ae9824c75ea635c29d19cbcb442596cc5fae44d355f39d74af9da9f5cdb5d20",
};

describe("mapPaymentRecord", () => {
  it("maps a tracked EURC payment to a SettledPayment", () => {
    expect(mapPaymentRecord(PAYMENT_FIXTURE, TRACKED, "testnet")).toEqual({
      operationId: "1234567890-1",
      asset: EURC,
      from: PAYMENT_FIXTURE.from,
      to: PAYMENT_FIXTURE.to,
      amount: "25.0000000",
      transactionHash: PAYMENT_FIXTURE.transaction_hash,
      createdAt: "2026-09-22T10:15:00Z",
      stellarExpertUrl: `https://stellar.expert/explorer/testnet/tx/${PAYMENT_FIXTURE.transaction_hash}`,
    });
  });

  it("filters out native XLM payments", () => {
    const native: StellarPaymentRecord = {
      ...PAYMENT_FIXTURE,
      asset_type: "native",
    };
    delete (native as Partial<StellarPaymentRecord>).asset_code;
    delete (native as Partial<StellarPaymentRecord>).asset_issuer;
    expect(mapPaymentRecord(native, TRACKED, "testnet")).toBeNull();
  });

  it("filters out a same-code asset from an untracked issuer", () => {
    const impostor: StellarPaymentRecord = {
      ...PAYMENT_FIXTURE,
      asset_issuer: "GCAXLW5AR7QYQQ7ZTHBHLB7FNS44ELEFSQEUDWK24UGHTLD5GBKPTSOB",
    };
    expect(mapPaymentRecord(impostor, TRACKED, "testnet")).toBeNull();
  });

  it("filters out non-payment operations", () => {
    const trustline: StellarPaymentRecord = {
      ...PAYMENT_FIXTURE,
      type: "change_trust",
    };
    expect(mapPaymentRecord(trustline, TRACKED, "testnet")).toBeNull();
  });

  it("keeps path payments that deliver a tracked asset", () => {
    const pathPayment: StellarPaymentRecord = {
      ...PAYMENT_FIXTURE,
      type: "path_payment_strict_send",
    };
    const mapped = mapPaymentRecord(pathPayment, TRACKED, "testnet");
    expect(mapped).not.toBeNull();
    expect(mapped!.asset).toEqual(EURC);
  });

  it("builds public-network explorer links for mainnet payments", () => {
    expect(stellarExpertTxUrl("public", "abc123")).toBe(
      "https://stellar.expert/explorer/public/tx/abc123",
    );
  });
});

describe("createStreamHandlers", () => {
  const baseConfig = {
    horizonUrl: "https://horizon-testnet.stellar.org",
    account: PAYMENT_FIXTURE.to,
    trackedAssets: TRACKED,
    network: "testnet" as const,
  };

  it("emits a SettledPayment for a tracked streamed record", () => {
    const emitted: SettledPayment[] = [];
    const { onmessage } = createStreamHandlers({
      ...baseConfig,
      onPayment: (payment) => emitted.push(payment),
    });
    onmessage(PAYMENT_FIXTURE);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]!.transactionHash).toBe(PAYMENT_FIXTURE.transaction_hash);
  });

  it("stays silent for records in untracked assets", () => {
    const emitted: SettledPayment[] = [];
    const { onmessage } = createStreamHandlers({
      ...baseConfig,
      onPayment: (payment) => emitted.push(payment),
    });
    onmessage({
      ...PAYMENT_FIXTURE,
      asset_issuer: "GCAXLW5AR7QYQQ7ZTHBHLB7FNS44ELEFSQEUDWK24UGHTLD5GBKPTSOB",
    });
    expect(emitted).toHaveLength(0);
  });

  it("forwards stream errors to onError", () => {
    const errors: unknown[] = [];
    const { onerror } = createStreamHandlers({
      ...baseConfig,
      onPayment: () => undefined,
      onError: (error) => errors.push(error),
    });
    onerror(new Error("stream disconnected"));
    expect(errors).toHaveLength(1);
  });
});

describe("createPaymentReader", () => {
  it("constructs without opening a connection", () => {
    // No network: constructing the reader must not touch the network API.
    // The stream itself only opens on start(), which tests never call.
    const reader = createPaymentReader({
      horizonUrl: "https://horizon-testnet.stellar.org",
      account: PAYMENT_FIXTURE.to,
      trackedAssets: TRACKED,
      network: "testnet",
      onPayment: () => undefined,
    });
    expect(typeof reader.start).toBe("function");
  });
});
