/**
 * Privy custody layer — typed interfaces for the organization-owned
 * non-custodial Stellar wallets that are this architecture's custody path.
 *
 * Grows into: Deliverable 1 (the Foundation creates its own wallet, the
 * on-ramp delivery target) and Deliverable 4 (organization onboarding: KYB →
 * wallet created by the organization in the white-label UI → email-code
 * sign-in → trustline signed by the owner → signer set). The signing glue
 * also serves every later deliverable that moves money (D2, D5, D6).
 *
 * Why interfaces plus pure helpers, no implementation: Privy supports Stellar
 * at its "Tier 2" — address derivation and raw Ed25519 signing over a hash the
 * caller supplies. There is no Privy transaction API to stub against, and
 * faking the signing path would misstate what exists. These interfaces pin
 * down the contract the implementation must satisfy; the implementation lands
 * with D1/D4 and is exercised against Privy's real API, never a mock of our
 * own invention. The helpers below are the parts that are pure logic — hash
 * validation and signer-weight arithmetic — so they are implemented and
 * tested here.
 *
 * Design constraints, stated so reviewers can hold us to them:
 * - ORGANIZATIONS CREATE THEIR OWN WALLETS. There is no call here that
 *   creates a wallet OpenCharities controls and later hands over. Wallet
 *   creation takes the owner's live session as an argument: the wallet does
 *   not exist until its owner is present, and the owner is the owner from the
 *   first moment. Key material is generated inside Privy's TEE; OpenCharities
 *   never holds it.
 * - OC HOLDS NO SIGNER KEY. Producing a signature requires a live,
 *   authenticated session belonging to a signer (email code). There is no
 *   interface here through which OC's server alone can produce a signature,
 *   and none may be added.
 * - THE SIGNER MODEL IS A PROPERTY OF THE WALLET, NOT ONE UNIVERSAL RULE.
 *   Organization wallets — the OpenCharities Foundation now, other
 *   foundations and organizations as they onboard — are multi-sig: several
 *   named signers must approve before a payment leaves, the way a
 *   two-signature bank mandate works. The two pilot initiative wallets start
 *   single-signer: non-custodial in exactly the same way, with one approving
 *   signer. An initiative that later formalizes moves to the organization
 *   model, which is a signer-set change on its own account.
 *   Stellar enforces either arrangement natively through the account's signer
 *   set and thresholds; this module models the signer set and the weight
 *   arithmetic that decides whether the signatures collected so far are
 *   enough to submit.
 * - Privy signs a 32-byte hash; everything else — transaction construction,
 *   trustlines, signer-set changes, sequence numbers, fees, submission,
 *   reading settled payments back — is OC's Stellar layer (src/stellar/),
 *   not Privy's.
 */

/** Discriminated result shape shared by all custody-layer calls. */
export type PrivyResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: PrivyError };

export type PrivyError =
  | { kind: "http"; status: number; body: string }
  | { kind: "network"; message: string }
  /** No live session, or the session expired before the call completed. */
  | { kind: "auth"; message: string }
  /** The address presented is not a signer on the wallet it tried to sign for. */
  | { kind: "not_a_signer"; walletId: string; signerAddress: string }
  | { kind: "config"; message: string };

/**
 * Which signer arrangement a wallet runs. The non-custodial position is
 * identical either way — the owner creates the wallet and holds its keys;
 * only the number of approvals a payment needs differs.
 *
 * - `organization` — the OpenCharities Foundation, and other foundations and
 *   organizations as they onboard. Multi-sig: several named signers approve
 *   before money leaves, enforced by the account's own threshold.
 * - `pilot_initiative` — the two pilot initiative wallets, which start with a
 *   single approving signer, that being what an individually led initiative
 *   can actually operate. An initiative that later formalizes moves to the
 *   `organization` model via a signer-set change on its own account.
 */
export type WalletSignerModel = "organization" | "pilot_initiative";

/**
 * A Stellar wallet created by, and owned by, an organization — the
 * OpenCharities Foundation itself, or an initiative organizer. OpenCharities
 * holds no key material for it and cannot move, block, or approve its funds.
 */
export interface OrganizationWallet {
  /** Privy wallet id. */
  walletId: string;
  /** Privy user id of the owner who created the wallet. */
  privyUserId: string;
  /** Ed25519 Stellar public key (G...), derived by Privy. */
  stellarAddress: string;
  /** OC's internal id for the KYB'd organization that owns this wallet. */
  organizationId: string;
  /** Multi-sig, or a single approving signer. Decides how the account's
   * signer set is validated before it is applied on-chain. */
  signerModel: WalletSignerModel;
  /** ISO-8601 creation timestamp, for the audit trail. */
  createdAt: string;
}

/**
 * Handle to a live authenticated session, produced by the email-code flow in
 * OC's white-label UI. Opaque by design: it exists only to prove "this person
 * is present" to the creation and signing surfaces. It is never persisted and
 * never held server-side beyond the request that uses it.
 */
export interface WalletSession {
  privyUserId: string;
  /** Email the code was sent to; the sign-in identity, not a display field. */
  email: string;
  /** Short-lived; calls fail with kind "auth" once expired. */
  expiresAt: string;
}

/**
 * Email-code sign-in — the headless flow OC's UI drives. The email, the code
 * entry, and session issuance are Privy's; the screens are OC's white-label
 * UI. No seed phrase is ever shown and no crypto vocabulary appears.
 */
export interface WalletAuth {
  /** Sends the one-time code to the sign-in email. */
  requestEmailCode(email: string): Promise<PrivyResult<void>>;
  /** Exchanges the entered code for a live session. */
  confirmEmailCode(
    email: string,
    code: string,
  ): Promise<PrivyResult<WalletSession>>;
}

export interface CreateWalletParams {
  /** The owner's live session. Without it there is no wallet to create. */
  session: WalletSession;
  /** OC's internal id for the organization; set only after KYB completes. */
  organizationId: string;
  /** Multi-sig, or a single approving signer. Decided at onboarding, from
   * what the owning entity is, not from anything OC prefers. */
  signerModel: WalletSignerModel;
  /** Caller-supplied idempotency key; retries must not create duplicates. */
  idempotencyKey: string;
}

/**
 * Wallet creation — the organization-onboarding side of D1/D4. Note what is
 * absent: there is no server-only creation call, because a wallet OC created
 * on its own would be a wallet OC controlled.
 */
export interface WalletCreation {
  /**
   * Creates the organization's own Stellar wallet under its own account. The
   * owner's session is required, so the wallet is owned from the first
   * moment; nothing is ever handed over afterwards.
   */
  createWallet(
    params: CreateWalletParams,
  ): Promise<PrivyResult<OrganizationWallet>>;
  /** Looks a previously created wallet up by OC's organization id. */
  getWalletForOrganization(
    organizationId: string,
  ): Promise<PrivyResult<OrganizationWallet | null>>;
}

/**
 * One named signer on a wallet — a board member, a treasurer, a second
 * director on an organization wallet; the organizer on a pilot initiative
 * wallet. `stellarAddress` is that signer's own Stellar key; weight is the
 * Stellar signer weight the account grants it.
 */
export interface MultisigSigner {
  /** Human-readable label shown in the approval UI, e.g. "Treasurer". */
  label: string;
  /** The signer's own Ed25519 Stellar public key (G...). */
  stellarAddress: string;
  /** Stellar signer weight, 1–255. */
  weight: number;
}

/**
 * The wallet's signer set and the medium threshold a payment must meet before
 * the network accepts it. Applied on-chain by a `setOptions` operation that
 * the wallet owner signs — OC constructs it, the owner authorizes it. A
 * multi-sig organization policy and a single-signer pilot initiative policy
 * are the same shape; they differ in the signers and threshold they carry,
 * and in which validation rule applies (see `validateSignerPolicy`).
 */
export interface MultisigPolicy {
  /** Total signature weight required for an outgoing payment. */
  threshold: number;
  signers: readonly MultisigSigner[];
}

export type MultisigPolicyProblem =
  | "no_signers"
  | "threshold_not_positive"
  | "threshold_exceeds_total_weight"
  | "weight_out_of_range"
  | "duplicate_signer_address"
  | "single_signer_sufficient";

export type MultisigPolicyValidation =
  | { ok: true }
  | { ok: false; problems: readonly MultisigPolicyProblem[] };

/** Stellar signer weights are a single byte, and 0 removes the signer. */
export const MIN_SIGNER_WEIGHT = 1;
export const MAX_SIGNER_WEIGHT = 255;

/** Sum of the weights of every signer in the policy. */
export function totalSignerWeight(policy: MultisigPolicy): number {
  return policy.signers.reduce((sum, signer) => sum + signer.weight, 0);
}

/**
 * Fewest signers whose combined weight reaches the threshold. Greedy over
 * descending weights, which is exact for this problem: taking the heaviest
 * remaining signer can never need more signatures than any alternative.
 * Returns null when the threshold cannot be reached at all.
 */
export function minimumSignerCount(policy: MultisigPolicy): number | null {
  const weights = policy.signers
    .map((signer) => signer.weight)
    .sort((a, b) => b - a);
  let remaining = policy.threshold;
  let count = 0;
  for (const weight of weights) {
    if (remaining <= 0) break;
    remaining -= weight;
    count += 1;
  }
  return remaining <= 0 ? count : null;
}

/**
 * Validates a signer set before it is applied on-chain, under the rule that
 * matches the wallet's signer model. The structural checks are the same for
 * every wallet; what differs is whether one signer acting alone is allowed.
 * On a `pilot_initiative` wallet it is — that is the arrangement — so
 * `single_signer_sufficient` is not raised.
 */
export function validateSignerPolicy(
  signerModel: WalletSignerModel,
  policy: MultisigPolicy,
): MultisigPolicyValidation {
  return validatePolicy(policy, {
    requireMultipleApprovers: signerModel === "organization",
  });
}

/**
 * Validates a multi-sig signer set — the organization-wallet rule.
 * `single_signer_sufficient` is a genuine failure here: an organization
 * wallet on which one person can move money on their own is not the multi-sig
 * arrangement this architecture promises. Pilot initiative wallets start
 * single-signer by design and are validated through `validateSignerPolicy`.
 */
export function validateMultisigPolicy(
  policy: MultisigPolicy,
): MultisigPolicyValidation {
  return validatePolicy(policy, { requireMultipleApprovers: true });
}

function validatePolicy(
  policy: MultisigPolicy,
  { requireMultipleApprovers }: { requireMultipleApprovers: boolean },
): MultisigPolicyValidation {
  const problems: MultisigPolicyProblem[] = [];
  if (policy.signers.length === 0) problems.push("no_signers");
  if (!Number.isInteger(policy.threshold) || policy.threshold < 1) {
    problems.push("threshold_not_positive");
  }
  if (
    policy.signers.some(
      (signer) =>
        !Number.isInteger(signer.weight) ||
        signer.weight < MIN_SIGNER_WEIGHT ||
        signer.weight > MAX_SIGNER_WEIGHT,
    )
  ) {
    problems.push("weight_out_of_range");
  }
  const addresses = new Set(policy.signers.map((s) => s.stellarAddress));
  if (addresses.size !== policy.signers.length) {
    problems.push("duplicate_signer_address");
  }
  if (problems.length === 0) {
    if (policy.threshold > totalSignerWeight(policy)) {
      problems.push("threshold_exceeds_total_weight");
    } else if (requireMultipleApprovers && minimumSignerCount(policy) === 1) {
      problems.push("single_signer_sufficient");
    }
  }
  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}

/** A signature collected from one signer over one transaction hash. */
export interface CollectedSignature {
  signerAddress: string;
  /** Lowercase hex Ed25519 signature over the 32-byte transaction hash. */
  signatureHex: string;
}

/**
 * Whether the signatures collected so far satisfy the policy. Signatures from
 * addresses that are not signers count for nothing, and a duplicate signature
 * from the same signer counts once — the same rules the network applies, so a
 * transaction is never submitted that Stellar would reject as underweight.
 */
export function hasSufficientSignatures(
  policy: MultisigPolicy,
  collected: readonly CollectedSignature[],
): boolean {
  const weightByAddress = new Map(
    policy.signers.map((signer) => [signer.stellarAddress, signer.weight]),
  );
  const counted = new Set<string>();
  let weight = 0;
  for (const signature of collected) {
    if (counted.has(signature.signerAddress)) continue;
    const signerWeight = weightByAddress.get(signature.signerAddress);
    if (signerWeight === undefined) continue;
    counted.add(signature.signerAddress);
    weight += signerWeight;
  }
  return weight >= policy.threshold;
}

/** A Stellar transaction hash is 32 bytes, presented as 64 lowercase hex. */
export function isTransactionHashHex(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

/**
 * Signing glue — the single point where Privy touches a Stellar transaction.
 * OC builds the transaction (src/stellar/), computes its 32-byte network hash,
 * and presents it to each signer for approval; this call turns one signer's
 * approval into an Ed25519 signature. It is called once per signer until
 * `hasSufficientSignatures` holds — several times on a multi-sig organization
 * wallet, once on a single-signer pilot initiative wallet.
 */
export interface StellarSignatureCollector {
  /**
   * Signs a Stellar transaction hash under one signer's authority. Requires
   * that signer's live session. OC cannot call this without a signer present;
   * that absence is the custody model.
   */
  signTransactionHash(params: {
    wallet: OrganizationWallet;
    session: WalletSession;
    /** Lowercase hex, exactly 64 chars: the 32-byte Stellar tx hash. */
    transactionHashHex: string;
  }): Promise<PrivyResult<CollectedSignature>>;
}

/**
 * Applying a signer set on-chain. The `setOptions` transaction is constructed
 * by OC's Stellar layer and signed by the wallet owner; this interface is the
 * custody-side view of that operation, kept here because the approval UI
 * consumes it alongside the calls above.
 */
export interface MultisigConfiguration {
  /**
   * Signs and submits the account's signer-set change. Fails with kind "auth"
   * without the owner's live session, and callers are expected to run
   * `validateSignerPolicy` for the wallet's own signer model before reaching
   * this point.
   */
  applyPolicy(params: {
    wallet: OrganizationWallet;
    session: WalletSession;
    policy: MultisigPolicy;
  }): Promise<PrivyResult<{ transactionHashHex: string }>>;
}

/**
 * Balance read — what an organization sees as "12,500 available" in its own
 * currency. Read from the public ledger, not from any partner's ledger; typed
 * here because the custody UI consumes it alongside the calls above.
 */
export interface WalletBalanceReader {
  /**
   * Stablecoin balance as a decimal string, exactly as the network reports
   * it; never parsed to a float.
   */
  getStablecoinBalance(
    wallet: OrganizationWallet,
    asset: { code: string; issuer: string },
  ): Promise<PrivyResult<{ balance: string; stellarExpertUrl: string }>>;
}
