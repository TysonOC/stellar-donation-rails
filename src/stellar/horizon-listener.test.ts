import { describe, expect, it } from "vitest";
import {
  decodeDonationMemo,
  encodeDonationMemo,
  MAX_DONATION_ID_BYTES,
  STELLAR_TEXT_MEMO_MAX_BYTES,
  utf8ByteLength,
} from "./memo";
import {
  createHorizonListener,
  createStreamHandlers,
  mapPaymentRecord,
  stellarExpertTxUrl,
  type HorizonPaymentRecord,
  type TracedPayment,
  type TrackedAsset,
} from "./horizon-listener";

// Circle's testnet EURC/USDC issuers, used here purely as fixture data.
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
const PAYMENT_FIXTURE: HorizonPaymentRecord = {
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
  transaction_attr: {
    memo: "oc:don_2026_000042",
    memo_type: "text",
  },
};

describe("memo codec", () => {
  it("round-trips a donation id through an oc: text memo", () => {
    const encoded = encodeDonationMemo("don_2026_000042");
    expect(encoded).toEqual({ ok: true, memo: "oc:don_2026_000042" });
    if (encoded.ok) {
      expect(decodeDonationMemo(encoded.memo)).toEqual({
        ok: true,
        donationId: "don_2026_000042",
      });
    }
  });

  it("accepts a donation id exactly at the 28-byte memo limit", () => {
    const donationId = "d".repeat(MAX_DONATION_ID_BYTES);
    const encoded = encodeDonationMemo(donationId);
    expect(encoded.ok).toBe(true);
    if (encoded.ok) {
      expect(utf8ByteLength(encoded.memo)).toBe(STELLAR_TEXT_MEMO_MAX_BYTES);
    }
  });

  it("rejects a donation id that would exceed 28 bytes", () => {
    const donationId = "d".repeat(MAX_DONATION_ID_BYTES + 1);
    const encoded = encodeDonationMemo(donationId);
    expect(encoded).toEqual({
      ok: false,
      reason: "memo_too_long",
      byteLength: STELLAR_TEXT_MEMO_MAX_BYTES + 1,
    });
  });

  it("guards on bytes, not characters (multi-byte UTF-8)", () => {
    // 13 two-byte characters: 13 chars but 26 bytes; +3 prefix bytes = 29.
    const donationId = "é".repeat(13);
    expect(utf8ByteLength(donationId)).toBe(26);
    expect(encodeDonationMemo(donationId)).toEqual({
      ok: false,
      reason: "memo_too_long",
      byteLength: 29,
    });
  });

  it("rejects an empty donation id", () => {
    expect(encodeDonationMemo("")).toEqual({
      ok: false,
      reason: "empty_donation_id",
    });
  });

  it("does not decode memos without the oc: prefix", () => {
    expect(decodeDonationMemo("invoice-4411")).toEqual({
      ok: false,
      reason: "not_oc_memo",
    });
  });

  it("does not decode a bare oc: prefix", () => {
    expect(decodeDonationMemo("oc:")).toEqual({
      ok: false,
      reason: "empty_donation_id",
    });
  });
});

describe("mapPaymentRecord", () => {
  it("maps a tracked EURC payment to a TracedPayment with a bound donation", () => {
    const mapped = mapPaymentRecord(PAYMENT_FIXTURE, TRACKED, "testnet");
    expect(mapped).toEqual({
      donationId: "don_2026_000042",
      asset: EURC,
      from: PAYMENT_FIXTURE.from,
      to: PAYMENT_FIXTURE.to,
      amount: "25.0000000",
      transactionHash: PAYMENT_FIXTURE.transaction_hash,
      createdAt: "2026-09-22T10:15:00Z",
      stellarExpertUrl: `https://stellar.expert/explorer/testnet/tx/${PAYMENT_FIXTURE.transaction_hash}`,
    });
  });

  it("keeps a tracked payment without an oc: memo, with donationId null", () => {
    const withoutMemo: HorizonPaymentRecord = {
      ...PAYMENT_FIXTURE,
      transaction_attr: { memo: "some-other-memo", memo_type: "text" },
    };
    const mapped = mapPaymentRecord(withoutMemo, TRACKED, "testnet");
    expect(mapped).not.toBeNull();
    expect(mapped!.donationId).toBeNull();
  });

  it("filters out native XLM payments", () => {
    const native: HorizonPaymentRecord = {
      ...PAYMENT_FIXTURE,
      asset_type: "native",
    };
    delete (native as Partial<HorizonPaymentRecord>).asset_code;
    delete (native as Partial<HorizonPaymentRecord>).asset_issuer;
    expect(mapPaymentRecord(native, TRACKED, "testnet")).toBeNull();
  });

  it("filters out a same-code asset from an untracked issuer", () => {
    const impostor: HorizonPaymentRecord = {
      ...PAYMENT_FIXTURE,
      asset_issuer: "GCAXLW5AR7QYQQ7ZTHBHLB7FNS44ELEFSQEUDWK24UGHTLD5GBKPTSOB",
    };
    expect(mapPaymentRecord(impostor, TRACKED, "testnet")).toBeNull();
  });

  it("filters out non-payment operations", () => {
    const trustline: HorizonPaymentRecord = {
      ...PAYMENT_FIXTURE,
      type: "change_trust",
    };
    expect(mapPaymentRecord(trustline, TRACKED, "testnet")).toBeNull();
  });

  it("keeps path payments that deliver a tracked asset", () => {
    const pathPayment: HorizonPaymentRecord = {
      ...PAYMENT_FIXTURE,
      type: "path_payment_strict_send",
    };
    const mapped = mapPaymentRecord(pathPayment, TRACKED, "testnet");
    expect(mapped).not.toBeNull();
    expect(mapped!.donationId).toBe("don_2026_000042");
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

  it("emits a TracedPayment for a tracked streamed record", () => {
    const emitted: TracedPayment[] = [];
    const { onmessage } = createStreamHandlers({
      ...baseConfig,
      onPayment: (payment) => emitted.push(payment),
    });
    onmessage(PAYMENT_FIXTURE);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]!.donationId).toBe("don_2026_000042");
  });

  it("stays silent for records in untracked assets", () => {
    const emitted: TracedPayment[] = [];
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

describe("createHorizonListener", () => {
  it("constructs without opening a connection", () => {
    // No network: constructing the listener must not touch Horizon.
    // The stream itself only opens on start(), which tests never call.
    const listener = createHorizonListener({
      horizonUrl: "https://horizon-testnet.stellar.org",
      account: PAYMENT_FIXTURE.to,
      trackedAssets: TRACKED,
      network: "testnet",
      onPayment: () => undefined,
    });
    expect(typeof listener.start).toBe("function");
  });
});
