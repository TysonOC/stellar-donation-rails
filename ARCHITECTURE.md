# Architecture

This file mirrors the architecture outline of the OpenCharities SCF Build
submission. It is sourced from the internal decision record and keeps that
record's discipline: **decided** and **proposed/pending** are never mixed.
Where a capability is pending a partner's written confirmation, this file
says so instead of asserting it.

The visual version of this outline is published at
[opencharities.com/stellar-architecture](https://opencharities.com/stellar-architecture).
This file is self-contained; the link is a convenience, not a dependency.

## Principles

- **Invisible blockchain.** The donor pays fiat; conversion to EURC
  happens silently; the recipient sees euros arriving. No donor or
  foundation touches a seed phrase, gas, or the word "crypto." The flow is
  invisible; the ecosystem choice is not — the platform openly builds on
  and credits Stellar.
- **Self-custody is the moat.** Each foundation owns its own Stellar
  wallet; OpenCharities never holds keys and cannot move, block, or
  approve a foundation's funds. That is the strongest available
  non-custody position under MiCA — and it is what makes every transfer a
  real transaction between accounts with real owners.
- **Genuine on-chain footprint.** Every wallet is a native Stellar
  account; every transfer is a native Stellar payment constructed and
  submitted by our own code. Traceability on Stellar Expert holds by
  construction. Hops that depend on a partner (the fiat edges) are marked
  pending until confirmed in writing, not asserted.
- **No own stablecoin, ever.** Donations settle in existing stablecoins
  (EURC); the blockchain layer stays backend-only in phase 1.
- **Decided vs proposed, kept separate.** Anything not explicitly decided
  is labelled pending or proposed, here and in every reviewer-facing
  surface.

## System overview

Two stacks exist; only one is the target of this repository.

**Built stack (sandbox-proven, not the target).** Globadyme (iDEAL one-off +
SEPA direct-debit recurring) → Monerium (EURe) → Gnosis Safe on Polygon.
Sandbox-shipped and e2e-tested in the platform repository. It proves the
product; its economics and reach are why it is being replaced.

**Stellar target stack (this repository; custody decision 2026-08-05).**

```
Donor (opencharities.com)
  │  EUR via Stripe checkout — iDEAL / card, one-off + recurring
  ▼
Stripe (PSP) ── checkout.session.completed ─► donation record   (src/stripe/)
  │  settlement
  ▼
On-ramp: EUR → EURC on Stellar via Bridge                        (src/bridge/)
  │  delivered to the Foundation's own Privy wallet address
  │  [pending Bridge written confirmation · named fallback: Circle Mint]
  ▼
Foundation Privy wallet — self-custodial, foundation-owned       (src/privy/)
  │  native Stellar payment, memo = donationId,                  (src/stellar/)
  │  constructed and submitted by our own code via Horizon
  ▼
Initiative organizer Privy wallet (one per initiative)
  │  payout approved by the foundation itself, MFA-gated
  ▼
Off-ramp: Stellar-source EURC → EUR SEPA to the foundation's
verified IBAN via Bridge      [pending Bridge written confirmation]
```

Decided: Stellar as the target chain; **Privy embedded self-custodial
wallets as the custody layer** (2026-08-05); Stripe as the PSP
(2026-07-21). Rationale for Stellar: sub-cent fees and ~5 second finality
make a €5 gift and a €50k transfer cost effectively the same; settlement in
EURC; public verifiability on Stellar Expert; the per-initiative wallet
model is deliberately SDP-compatible as payout geographies grow (follow-up
round, not this Build).

## Custody model — foundation-owned self-custody

The custody layer is Privy embedded self-custodial Stellar wallets, **owned
by the foundations themselves**. The onboarding sequence is designed so
that no funds ever sit in a wallet OpenCharities controls:

1. **KYB onboarding.** The foundation (Dutch stichting: KvK, UBO, board) is
   verified before anything is provisioned.
2. **Wallet pregeneration.** A Stellar wallet is pregenerated against the
   foundation's identity — the address exists before first login.
3. **Ownership assignment — before any funds land.** The wallet's owner is
   set to the foundation. From that point the foundation is the only party
   that can authorize signatures; OpenCharities holds no signer key and
   cannot move, block, or approve funds. EURC is routed to the address only
   after this step.
4. **Email-code sign-in.** The foundation signs in with an email one-time
   code inside OpenCharities' fully white-label UI. No seed phrase is ever
   shown; no crypto vocabulary appears.
5. **Foundation-approved payouts.** Every outgoing payment is approved by
   the foundation itself in that UI, MFA-gated. OpenCharities constructs
   the transaction and presents it; only the foundation's live session can
   sign it.

Privy's role is deliberately narrow: key management (sharded, reconstituted
only inside a TEE) and raw Ed25519 signing over a transaction hash we
supply. Privy supports Stellar at its "Tier 2" — address derivation and
raw-sign — which is precisely why the entire Stellar transaction layer below
is OpenCharities' own engineering, funded by this award.

## Donation flow: sequence

1. Donor completes Stripe checkout (one-off or recurring) on
   opencharities.com. The checkout session carries our `donation_id` in its
   metadata.
2. Stripe delivers `checkout.session.completed`. The webhook handler
   (`src/stripe/webhook.ts`) verifies the HMAC-SHA256 signature and produces
   a typed `DonationEvent`; the donation record is created.
3. Stripe settlement flows to the on-ramp: EUR converts to EURC on Stellar,
   delivered to the Foundation's own Privy wallet address. Planned provider:
   Bridge (`src/bridge/client.ts`) — this leg is **pending Bridge's written
   confirmation**; the named fallback is Circle Mint, EURC's institutional
   issuer.
4. The converted funds arrive in the Foundation's self-custodial Stellar
   wallet. Our Horizon listener (`src/stellar/horizon-listener.ts`) observes
   the payment on the public ledger and confirms it independently of any
   provider's API.
5. The traceability ledger binds the donation record to its on-chain
   references; the donor gets a shareable status URL showing fiat-in →
   conversion → wallet with real transaction references (D2).

## Payout flow: sequence

1. OpenCharities constructs a native Stellar payment from the Foundation
   wallet to the initiative organizer's wallet — amount, EURC asset, and a
   text memo carrying the donation binding (`oc:<donationId>`).
2. The foundation reviews the payout in the white-label UI ("Transfer
   €X to initiative Y — Approve") and approves it, MFA-gated. The approval
   produces a signature over the transaction hash via the foundation-owned
   wallet; OpenCharities cannot produce that signature itself.
3. The signed transaction is submitted via Horizon. The transfer is a
   genuine public-ledger payment between two foundation/organizer-owned
   accounts — openable on Stellar Expert by construction.
4. The Horizon listener confirms the transfer; the traceability ledger and
   the public per-initiative page are updated with the transaction hash and
   explorer link.
5. When the organizer cashes out, the off-ramp converts Stellar-source EURC
   to EUR SEPA on the foundation's verified IBAN — foundation-approved and
   MFA-gated like every payout. Planned provider: Bridge; **pending written
   confirmation**, same fallback posture as the on-ramp.

## Stellar-native engineering we build ourselves

Privy signs hashes; it does not construct, submit, or trace anything. What
this award funds is the Stellar-side product, all of it landing in this
repository:

- **Transaction construction + submission** — payments built with
  `@stellar/stellar-sdk` (sequence numbers, fees, memos), hashes prepared
  for Privy `rawSign`, signed envelopes submitted via Horizon. Stub glue:
  `src/privy/`.
- **EURC trustlines** — holding EURC requires a trustline to the issuer;
  we establish it during wallet setup as part of onboarding (D3).
- **Memo conventions** — `oc:<donationId>` text memos with a strict 28-byte
  guard: the donation ↔ transaction binding. Stub: `src/stellar/memo.ts`.
- **Horizon stream ingestion** — payment streaming per account, asset
  filtering on code + issuer. The stub covers the stream wiring and asset
  filtering; the SDK's `stream()` already auto-reconnects and advances its
  cursor in-session — what D2 adds is durable cursor persistence across
  restarts. Stub: `src/stellar/horizon-listener.ts`.
- **Balance reads** — foundations see "€12,500 allocated," never an
  address; the number is read from Horizon, not from a partner ledger.
- **Stellar Expert deep links** — every confirmed hop rendered as a public,
  clickable explorer link on the traceability pages.

This layer is provider-independent by design: whichever vendor serves the
fiat edges, the wallets, payments, and trace pipeline are native Stellar.

### Stellar account mechanics

- **Trustlines.** Holding EURC requires a trustline to the issuer. We
  establish trustlines ourselves during wallet setup — a foundation-signed
  changeTrust operation, part of D3 onboarding.
- **Reserves.** Every Stellar account carries a base reserve, and each
  trustline adds one. The Foundation funds these reserves; sponsored
  reserves are the plan for organizer wallets, so organizers never need to
  hold XLM.
- **Fees.** Transactions pay network fees in XLM, so wallets are
  provisioned with a small XLM balance at creation.
- **Issuer addresses** (source: developers.circle.com stablecoin address
  pages):
  - Testnet EURC: `GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO`
  - Mainnet EURC: `GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2`
  - Testnet USDC: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
  - Mainnet USDC: `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`

  Donations settle in EURC; the listener also tracks USDC so a future USD
  corridor needs no pipeline change.

## Partner status

**Decided**

- **Privy as the custody layer** (2026-08-05): embedded self-custodial
  Stellar wallets, strictly user-owned by each foundation. Pregeneration,
  user-owned ownership assignment, email OTP, and raw-sign on Stellar are
  documented, generally available Privy functionality.
- **Stripe as the PSP** (2026-07-21) for fiat collection.

**Pending written confirmation**

- **Bridge on-ramp** — EUR → EURC on Stellar delivered to external (Privy)
  addresses. Bridge confirmed in writing (2026-08-04) that it cannot
  *custody* Stellar wallets — that answer is what moved custody to Privy;
  whether Bridge serves this delivery leg awaits its written answer. Named
  fallback: **Circle Mint** (EURC's institutional issuer).
- **Bridge off-ramp** — Stellar-source EURC → EUR SEPA for a KYB'd
  stichting. Same status; same fallback posture.
- **Privy Enterprise items** — key quorums and organization wallets
  (multi-board-member ownership) are Enterprise-tier; written answers on
  quorum-update semantics and pricing are pending. The single-owner
  user-owned path needs none of them.
- Commercial terms are not signed with either partner; KYB onboarding is
  gated on the Foundation's ANBI registration (sign-off expected), which is
  why production KYB is an explicit prerequisite inside Deliverable 6
  rather than an assumed given.

**What the pending edges do not affect:** the wallets, the Foundation →
organizer payments, the memo binding, and the explorer traceability are all
native Stellar constructs under our own code — they hold regardless of
which provider serves the fiat edges.

## Regulatory posture

Custody sits with the foundations themselves — strictly user-owned Privy
wallets in which OpenCharities holds no signer key and cannot initiate,
approve, or block a transaction. This is a designed regulatory position:

- **OpenCharities** provides software, not custody. Under MiCA
  Art. 3(1)(17), custody turns on *controlling* crypto-assets or the means
  of access on behalf of clients; with no key and no unilateral capability,
  OpenCharities has the strongest available non-custody argument. The
  "shared control ≠ control" reading for sharded-key setups is the
  consensus lean, not settled law — Dutch counsel sign-off is a stated open
  item, not assumed.
- **The Foundation's own funds** in its own wallet are outside MiCA scope
  entirely: holding your own assets is not a crypto-asset service to
  clients. Donations are legally gifts to the Foundation with an allocation
  wish; ownership transfers to an organizer only at the on-chain payment to
  the organizer's own wallet.
- **Scope honesty:** self-custody fits our Foundation and the smaller
  foundations we target first. Larger NGOs that require a licensed
  custodian are a future milestone for when a regulated provider supports
  Stellar custody — stated as roadmap, not offered today.

The receiving entity is the OpenCharities Foundation, on the ANBI track
(Dutch public-benefit-institution status), with registration pending and
sign-off expected.
