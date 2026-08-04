# Architecture

This file mirrors the architecture outline of the OpenCharities SCF Build
submission. It is sourced from the internal decision record and keeps that
record's discipline: **decided** and **proposed/pending** are never mixed.
Where a capability is pending vendor confirmation, this file says so instead
of asserting it.

The visual version of this outline is published at
[opencharities.com/stellar-architecture](https://opencharities.com/stellar-architecture).
This file is self-contained; the link is a convenience, not a dependency.

## Principles

- **Invisible blockchain.** The donor pays fiat; conversion to EURC/USDC
  happens silently; the recipient sees local currency or a stablecoin
  balance. No donor or organizer touches a wallet, seed phrase, gas, or the
  word "crypto." The flow is invisible; the ecosystem choice is not — the
  platform openly builds on and credits Stellar.
- **Custody with a regulated third party — deliberate, not a compromise.**
  Outsourcing custody keeps MiCAR CASP registration, an EMI licence,
  fund-safeguarding obligations, and direct KYC/AML liability off
  OpenCharities (decision locked 2026-07-09).
- **Genuine on-chain footprint.** Traceability is only claimed where a real
  public-ledger transaction exists. Any hop not yet confirmed to be public is
  marked pending in this document, not asserted.
- **No own stablecoin, ever.** Donations settle in existing stablecoins
  (EURC/USDC); the blockchain layer stays backend-only in phase 1.
- **Decided vs proposed, kept separate.** Anything not explicitly decided is
  labelled pending or proposed, here and in every reviewer-facing surface.

## System overview

Two stacks exist; only one is the target of this repository.

**Built stack (sandbox-proven, not the target).** Globadyme (iDEAL one-off +
SEPA direct-debit recurring) → Monerium (EURe) → Gnosis Safe on Polygon.
Sandbox-shipped and e2e-tested in the platform repository. It proves the
product; its economics and reach are why it is being replaced.

**Stellar target stack (this repository; core vendor decisions 2026-07-21).**

```
Donor (opencharities.com)
  │  EUR / USD via Stripe checkout (one-off + recurring)
  ▼
Stripe (PSP) ── checkout.session.completed webhook ─► donation record
  │  settlement                                        (src/stripe/)
  ▼
Bridge virtual account (Foundation)                    (src/bridge/)
  │  auto-conversion EUR/USD → EURC/USDC on Stellar
  ▼
Foundation Stellar wallet ◄─ Horizon listener confirms (src/stellar/)
  │                          independently of Bridge
  │  milestone approved → release instruction
  ▼
Segregated organizer wallet (one per organizer)
  │    [public-ledger transfers between custodied wallets: PENDING Bridge
  │     confirmation — see "Bridge dependency status" below]
  ▼
Bridge off-ramp: Visa card spend · withdrawal to local payment rails
```

Decided: Stellar as the target chain; Bridge as the custody + conversion
stack; Stripe as the PSP (Stripe acquired Bridge — collection and conversion
sit with one vendor relationship). Rationale for Stellar: sub-cent fees and
~5 second finality make a €5 gift and a €50k transfer cost effectively the
same; settlement in EURC/USDC; public verifiability on Stellar Expert; the
per-organizer wallet model is deliberately SDP-compatible; anchor off-ramps
extend reach beyond card rails.

## M1 — donation acceptance on-chain: sequence

1. Donor completes Stripe checkout (one-off or recurring) on
   opencharities.com. The checkout session carries our `donation_id` in its
   metadata.
2. Stripe delivers `checkout.session.completed`. The webhook handler
   (`src/stripe/webhook.ts`) verifies the HMAC-SHA256 signature and produces
   a typed `DonationEvent`; the donation record is created.
3. Stripe settlement flows into the Foundation's Bridge virtual account
   (`src/bridge/client.ts` provisions and reads these accounts).
4. Bridge auto-converts EUR/USD into EURC/USDC on Stellar.
5. The converted funds arrive in the Foundation's Stellar wallet.
6. Our own Horizon listener (`src/stellar/horizon-listener.ts`) observes the
   payment on the public ledger and confirms it independently of Bridge's
   API.
7. The memo convention `oc:<donationId>` (`src/stellar/memo.ts`, 28-byte
   guarded) binds donation record ↔ on-chain transaction for transactions we
   construct. For Bridge-constructed conversion legs, the binding uses
   Bridge's transfer records (transfer id, amount, timestamp, destination);
   whether those legs settle on a public chain in sandbox is itself pending —
   see "Bridge dependency status."

## M2 — disbursement and spending: sequence

This milestone delivers the milestone-based disbursement flow — the
abstract's differentiator: funds release only against approved milestone
evidence.

1. An initiative organizer submits milestone evidence.
2. The Foundation board reviews the evidence and approves the release.
3. A release instruction is issued against the custody layer (Bridge), bound
   to the approved milestone.
4. The Foundation → organizer transfer executes on Stellar to the
   organizer's segregated wallet. Whether Bridge executes this hop as a
   genuine public-ledger transaction between custodied wallets — rather than
   an internal ledger entry — is pending Bridge's written confirmation; the
   Privy self-custody fallback guarantees a genuine on-chain leg either way
   (see "Bridge dependency status").
5. The Horizon listener confirms the transfer and the traceability ledger is
   updated with the transaction hash.
6. The public trail: each confirmed hop is linked on Stellar Expert from the
   initiative's traceability page.

## Stellar-native engineering we build ourselves

Bridge converts and custodies; it does not make donations traceable. What
this award funds is the Stellar-side product: Horizon ingestion and
independent on-chain confirmation, the memo binding convention, the
traceability ledger and public per-initiative pages, and the
milestone-disbursement flow — plus migrating a working donation platform's
full rail (and its charities' volume) onto Stellar.

Independent of any custody vendor:

- **Horizon stream ingestion** — payment streaming per account, asset
  filtering on code + issuer (EURC/USDC). The stub covers the stream wiring
  and asset filtering; the SDK's `stream()` already auto-reconnects and
  advances its cursor in-session — what D3 adds is durable cursor
  persistence across restarts. Stub: `src/stellar/horizon-listener.ts`.
- **Memo conventions** — `oc:<donationId>` text memos with a strict 28-byte
  guard, the donation ↔ transaction binding. Stub: `src/stellar/memo.ts`.
- **Stellar Expert deep links** — every confirmed hop rendered as a public,
  clickable explorer link on the traceability pages.

This layer is Bridge-independent by design: the moment funds touch the public
ledger, the trace pipeline works unchanged.

### Stellar account mechanics

- **Trustlines.** Holding EURC/USDC requires a trustline to each issuer. For
  custodied wallets, Bridge establishes and manages the trustlines. For the
  Privy self-custody fallback, we establish the trustlines ourselves during
  wallet setup.
- **Reserves.** Every Stellar account carries a base reserve, and each
  trustline adds one. In the fallback path — the wallets we control — the
  Foundation funds these reserves; sponsored reserves are an option for
  organizer wallets there, so organizers never need to hold XLM.
- **Fees.** Transactions we construct ourselves (fallback path) pay network
  fees in XLM, so those wallets are provisioned with a small XLM balance.
- **Issuer addresses** (source: developers.circle.com stablecoin address
  pages):
  - Testnet USDC: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
  - Testnet EURC: `GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO`
  - Mainnet USDC: `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`
  - Mainnet EURC: `GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2`

## Bridge dependency status

**Decided**

- Bridge committed as the core custody + conversion stack (decision
  2026-07-21, after a technical call with Bridge)
- Stripe as the PSP — Stripe acquired Bridge, so collection and conversion
  sit with one vendor relationship
- Custody with a regulated third party is deliberate: no CASP registration,
  EMI licence, or fund-safeguarding obligations land on OpenCharities

**Pending confirmation**

- Whether Bridge supports segregated per-organizer custodied Stellar wallets
  with genuine public-ledger transfers between them (rather than internal
  ledger entries) — Bridge's written answer is pending; this decides whether
  every hop is natively openable on Stellar Expert
- Commercial terms are not yet signed; KYB onboarding is gated on the
  Foundation's ANBI registration (sign-off expected)
- Whether Bridge sandbox transactions settle on a public chain during the
  build phase

**Mitigation**

- Privy self-custody wallets for the Foundation as a temporary traceability
  fallback — guarantees genuine on-chain transfers while the
  regulated-custody positioning stays intact
- If Bridge sandbox transactions do not settle on a public chain, we publish
  the raw Bridge API records for each transaction so reviewers can audit the
  flow regardless
- Our Horizon stream ingestion and memo conventions are Bridge-independent:
  the moment funds touch the public ledger, the trace pipeline works
  unchanged

## Regulatory posture

Custody sits deliberately with a regulated third party. This is a designed
regulatory position, not a temporary concession: by never holding donor funds
or keys itself, OpenCharities takes no MiCAR CASP registration, no EMI
licence, no fund-safeguarding obligations, and no direct KYC/AML liability.
The position was locked on 2026-07-09 and every architecture choice in this
document is downstream of it — including why the Privy fallback is scoped to
Foundation traceability only, not a reversal of the custody model.

The receiving entity is the OpenCharities Foundation, on the ANBI track
(Dutch public-benefit-institution status). ANBI registration is pending with
sign-off expected; it gates KYB onboarding with Bridge, which is why
Foundation KYB on Bridge production is an explicit prerequisite inside
Deliverable 7 rather than an assumed given.
