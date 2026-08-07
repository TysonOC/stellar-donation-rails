/**
 * Privy custody layer — typed interfaces for the foundation-owned
 * self-custodial Stellar wallets that are this architecture's custody path.
 *
 * Grows into: Deliverable 3 (Privy embedded self-custodial Stellar wallets:
 * KYB onboarding → pregenerated wallet → ownership assignment before funds
 * land → email-code sign-in → EURC trustline). The rawSign glue also serves
 * every later deliverable that signs a payment (D4, D5, D7).
 *
 * Why interfaces only, no implementation: Privy supports Stellar at its
 * "Tier 2" — address derivation and raw Ed25519 signing over a hash the
 * caller supplies. There is no Privy transaction API to stub against, and
 * faking the signing path would misstate what exists. These interfaces pin
 * down the contract OC's D3 implementation must satisfy; the implementation
 * lands with D3 and is exercised against Privy's real API, never a mock of
 * our own invention.
 *
 * Design constraints, stated so reviewers can hold us to them:
 * - OWNERSHIP BEFORE FUNDS. A pregenerated wallet answers to the app's
 *   server until an owner is assigned. `assignOwnership` MUST complete —
 *   with the foundation as sole owner — before any EURC is routed to the
 *   address. The types make that ordering explicit: only an
 *   `OwnedFoundationWallet` may appear in fund-routing or signing calls.
 * - OC HOLDS NO SIGNER KEY. Signing requires the foundation's live,
 *   authenticated session (email OTP, MFA-gated for payouts). There is no
 *   interface here through which OC's server alone can produce a signature,
 *   and none may be added.
 * - Privy signs a 32-byte hash; everything else — transaction construction,
 *   trustlines, sequence numbers, fees, Horizon submission, balance reads —
 *   is OC's Stellar layer (src/stellar/), not Privy's.
 */

/** Discriminated result shape shared by all custody-layer calls. */
export type PrivyResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: PrivyError };

export type PrivyError =
  | { kind: "http"; status: number; body: string }
  | { kind: "network"; message: string }
  | { kind: "auth"; message: string }
  | {
      /** Ordering violation: funds/signing attempted before ownership. */
      kind: "not_owner_assigned";
      walletId: string;
    }
  | { kind: "config"; message: string };

/**
 * A wallet pregenerated for a KYB'd foundation, before ownership assignment.
 * The Stellar address exists and can be published, but NO funds may be
 * routed to it in this state — it still answers to the app's server.
 */
export interface PregeneratedWallet {
  readonly state: "pregenerated";
  /** Privy wallet id. */
  walletId: string;
  /** Privy user id the wallet was pregenerated against. */
  privyUserId: string;
  /** Ed25519 Stellar public key (G...), derived by Privy. */
  stellarAddress: string;
}

/**
 * A wallet whose ownership has been assigned to the foundation. From this
 * state on, only the foundation can authorize signatures; the app cannot.
 * This is the only wallet state fund-routing and signing calls accept.
 */
export interface OwnedFoundationWallet {
  readonly state: "foundation_owned";
  walletId: string;
  privyUserId: string;
  stellarAddress: string;
  /** OC's internal id for the KYB'd foundation that owns this wallet. */
  foundationId: string;
  /** ISO-8601 timestamp of the ownership assignment, for the audit trail. */
  ownershipAssignedAt: string;
}

export interface PregenerateWalletParams {
  /** OC's internal id for the foundation; set only after KYB completes. */
  foundationId: string;
  /** Login email the wallet is pregenerated against (the foundation's). */
  email: string;
  /** Caller-supplied idempotency key; retries must not create duplicates. */
  idempotencyKey: string;
}

export interface AssignOwnershipParams {
  wallet: PregeneratedWallet;
  /**
   * The Privy owner to assign: the foundation's own user (email-OTP path)
   * or an organization user / key quorum (Enterprise path — written
   * answers from Privy pending; see ARCHITECTURE.md "Partner status").
   */
  ownerUserId: string;
}

/**
 * Provisioning surface — the KYB-onboarding side of D3. Both calls are
 * server-initiated; note that neither can sign anything.
 */
export interface WalletProvisioning {
  /** Creates the wallet before first login; address exists immediately. */
  pregenerateWallet(
    params: PregenerateWalletParams,
  ): Promise<PrivyResult<PregeneratedWallet>>;
  /**
   * Assigns the foundation as owner. MUST complete before any funds are
   * routed to `wallet.stellarAddress`; the return type is the proof the
   * rest of the codebase demands.
   */
  assignOwnership(
    params: AssignOwnershipParams,
  ): Promise<PrivyResult<OwnedFoundationWallet>>;
}

/**
 * Handle to a foundation's live authenticated session, produced by the
 * email-OTP flow in OC's white-label UI. Opaque by design: it exists only
 * to prove "the foundation is present" to the signing surface. It is never
 * persisted and never held server-side beyond the request that uses it.
 */
export interface FoundationSession {
  privyUserId: string;
  /** Short-lived; signing calls fail with kind "auth" once expired. */
  expiresAt: string;
}

/**
 * Email-OTP auth handoff — the headless flow OC's UI drives. The OTP email,
 * code entry, and session issuance are Privy's; the screens are OC's.
 */
export interface FoundationAuth {
  /** Sends the one-time code to the foundation's login email. */
  requestEmailCode(email: string): Promise<PrivyResult<void>>;
  /** Exchanges the entered code for a live session. */
  confirmEmailCode(
    email: string,
    code: string,
  ): Promise<PrivyResult<FoundationSession>>;
}

/**
 * Raw-sign glue — the single point where Privy touches a Stellar
 * transaction. OC builds the transaction (src/stellar/), computes its
 * 32-byte network hash, and presents it to the foundation for approval;
 * this call turns the foundation's approval into an Ed25519 signature.
 */
export interface StellarRawSigner {
  /**
   * Signs a Stellar transaction hash under the foundation's authority.
   * Requires the foundation's live session — payout signatures are
   * additionally MFA-gated in the approval UI. The app cannot call this
   * without the foundation; that absence is the custody model.
   */
  signTransactionHash(params: {
    wallet: OwnedFoundationWallet;
    session: FoundationSession;
    /** Lowercase hex, exactly 64 chars: the 32-byte Stellar tx hash. */
    transactionHashHex: string;
  }): Promise<PrivyResult<{ signatureHex: string }>>;
}

/**
 * Balance read — what the foundation sees as "€12,500 allocated". Read
 * from Horizon (public ledger), not from any partner ledger; typed here
 * because the custody UI consumes it alongside the calls above.
 */
export interface WalletBalanceReader {
  /** EURC balance as a decimal string, as Horizon reports it; never a float. */
  getEurcBalance(
    wallet: OwnedFoundationWallet,
  ): Promise<PrivyResult<{ balance: string; stellarExpertUrl: string }>>;
}
