import { describe, expect, it } from "vitest";
import {
  hasSufficientSignatures,
  isTransactionHashHex,
  minimumSignerCount,
  totalSignerWeight,
  validateMultisigPolicy,
  validateSignerPolicy,
  type MultisigPolicy,
} from "./wallets";

// Fixture signer addresses are valid ed25519 strkeys derived
// deterministically (seed = sha256("stellar-donation-rails fixture:
// <label>")); unfunded, regenerable, never real accounts.
const CHAIR = "GCPDVPYGZ26GUVCS2T6576GBZDN2S3JXFZ4S5XIZYCD3RMO7MIFAEU5A";
const TREASURER = "GBO3LSV3VB6ZUEMCXGE7XNXESX77WMWBZMQZX7A6RHH2HNI4KKZURJJS";
const SECRETARY = "GCAXLW5AR7QYQQ7ZTHBHLB7FNS44ELEFSQEUDWK24UGHTLD5GBKPTSOB";

/** Two-of-three board approval: any two named signers can release a payment. */
const TWO_OF_THREE: MultisigPolicy = {
  threshold: 2,
  signers: [
    { label: "Chair", stellarAddress: CHAIR, weight: 1 },
    { label: "Treasurer", stellarAddress: TREASURER, weight: 1 },
    { label: "Secretary", stellarAddress: SECRETARY, weight: 1 },
  ],
};

/** A pilot initiative wallet: self-custodial, one approving signer. */
const SINGLE_SIGNER: MultisigPolicy = {
  threshold: 1,
  signers: [{ label: "Organizer", stellarAddress: CHAIR, weight: 1 }],
};

describe("multisig policy validation", () => {
  it("accepts a two-of-three board policy", () => {
    expect(validateMultisigPolicy(TWO_OF_THREE)).toEqual({ ok: true });
    expect(totalSignerWeight(TWO_OF_THREE)).toBe(3);
    expect(minimumSignerCount(TWO_OF_THREE)).toBe(2);
  });

  it("rejects a policy one signer alone can satisfy", () => {
    const policy: MultisigPolicy = {
      threshold: 1,
      signers: TWO_OF_THREE.signers,
    };
    expect(validateMultisigPolicy(policy)).toEqual({
      ok: false,
      problems: ["single_signer_sufficient"],
    });
  });

  it("rejects a policy whose weighted signer can act alone", () => {
    const policy: MultisigPolicy = {
      threshold: 2,
      signers: [
        { label: "Director", stellarAddress: CHAIR, weight: 2 },
        { label: "Treasurer", stellarAddress: TREASURER, weight: 1 },
      ],
    };
    expect(validateMultisigPolicy(policy)).toEqual({
      ok: false,
      problems: ["single_signer_sufficient"],
    });
  });

  it("rejects a threshold no combination of signers can reach", () => {
    const policy: MultisigPolicy = { threshold: 4, signers: TWO_OF_THREE.signers };
    expect(validateMultisigPolicy(policy)).toEqual({
      ok: false,
      problems: ["threshold_exceeds_total_weight"],
    });
    expect(minimumSignerCount(policy)).toBeNull();
  });

  it("rejects an empty signer set and a non-positive threshold", () => {
    const validation = validateMultisigPolicy({ threshold: 0, signers: [] });
    expect(validation.ok).toBe(false);
    if (!validation.ok) {
      expect(validation.problems).toContain("no_signers");
      expect(validation.problems).toContain("threshold_not_positive");
    }
  });

  it("rejects out-of-range weights and duplicated signer addresses", () => {
    const validation = validateMultisigPolicy({
      threshold: 2,
      signers: [
        { label: "Chair", stellarAddress: CHAIR, weight: 0 },
        { label: "Chair again", stellarAddress: CHAIR, weight: 1 },
      ],
    });
    expect(validation.ok).toBe(false);
    if (!validation.ok) {
      expect(validation.problems).toContain("weight_out_of_range");
      expect(validation.problems).toContain("duplicate_signer_address");
    }
  });
});

describe("signer policy per wallet signer model", () => {
  it("accepts a single-signer policy on a pilot initiative wallet", () => {
    expect(validateSignerPolicy("pilot_initiative", SINGLE_SIGNER)).toEqual({
      ok: true,
    });
    expect(minimumSignerCount(SINGLE_SIGNER)).toBe(1);
  });

  it("rejects that same policy on an organization wallet", () => {
    expect(validateSignerPolicy("organization", SINGLE_SIGNER)).toEqual({
      ok: false,
      problems: ["single_signer_sufficient"],
    });
    expect(validateMultisigPolicy(SINGLE_SIGNER)).toEqual({
      ok: false,
      problems: ["single_signer_sufficient"],
    });
  });

  it("accepts a multi-sig policy under either model", () => {
    expect(validateSignerPolicy("organization", TWO_OF_THREE)).toEqual({
      ok: true,
    });
    expect(validateSignerPolicy("pilot_initiative", TWO_OF_THREE)).toEqual({
      ok: true,
    });
  });

  it("still applies the structural checks to a pilot initiative wallet", () => {
    const validation = validateSignerPolicy("pilot_initiative", {
      threshold: 3,
      signers: [{ label: "Organizer", stellarAddress: CHAIR, weight: 1 }],
    });
    expect(validation).toEqual({
      ok: false,
      problems: ["threshold_exceeds_total_weight"],
    });
    expect(validateSignerPolicy("pilot_initiative", { threshold: 0, signers: [] }).ok).toBe(
      false,
    );
  });
});

describe("hasSufficientSignatures", () => {
  it("is satisfied by the organizer's single approval on a pilot wallet", () => {
    expect(
      hasSufficientSignatures(SINGLE_SIGNER, [
        { signerAddress: CHAIR, signatureHex: "aa" },
      ]),
    ).toBe(true);
    expect(hasSufficientSignatures(SINGLE_SIGNER, [])).toBe(false);
  });

  it("is false with one of the two required approvals", () => {
    expect(
      hasSufficientSignatures(TWO_OF_THREE, [
        { signerAddress: CHAIR, signatureHex: "aa" },
      ]),
    ).toBe(false);
  });

  it("is true once two distinct signers have approved", () => {
    expect(
      hasSufficientSignatures(TWO_OF_THREE, [
        { signerAddress: CHAIR, signatureHex: "aa" },
        { signerAddress: TREASURER, signatureHex: "bb" },
      ]),
    ).toBe(true);
  });

  it("counts a repeated signer once", () => {
    expect(
      hasSufficientSignatures(TWO_OF_THREE, [
        { signerAddress: CHAIR, signatureHex: "aa" },
        { signerAddress: CHAIR, signatureHex: "cc" },
      ]),
    ).toBe(false);
  });

  it("ignores signatures from addresses that are not signers", () => {
    const stranger = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
    expect(
      hasSufficientSignatures(TWO_OF_THREE, [
        { signerAddress: CHAIR, signatureHex: "aa" },
        { signerAddress: stranger, signatureHex: "bb" },
      ]),
    ).toBe(false);
  });
});

describe("isTransactionHashHex", () => {
  it("accepts 64 lowercase hex characters", () => {
    expect(
      isTransactionHashHex(
        "0ae9824c75ea635c29d19cbcb442596cc5fae44d355f39d74af9da9f5cdb5d20",
      ),
    ).toBe(true);
  });

  it("rejects uppercase, short, and non-hex values", () => {
    expect(
      isTransactionHashHex(
        "0AE9824C75EA635C29D19CBCB442596CC5FAE44D355F39D74AF9DA9F5CDB5D20",
      ),
    ).toBe(false);
    expect(isTransactionHashHex("0ae9824c")).toBe(false);
    expect(isTransactionHashHex("z".repeat(64))).toBe(false);
  });
});
