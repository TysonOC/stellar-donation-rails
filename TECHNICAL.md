# Technical reference

Stack, module layout, interfaces, testing discipline, and security model
for this repository. What the system *is* and *why* lives in
[ARCHITECTURE.md](ARCHITECTURE.md); this file covers how the code is built.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | `tsc --noEmit` is a first-class check |
| Runtime target | Node ≥ 20, ESM | WebCrypto used for HMAC — no crypto deps |
| Stellar | `@stellar/stellar-sdk` 16.x | The only runtime dependency |
| Tests | Vitest | Offline by construction (see Testing) |
| PSP | Stripe — webhook intake implemented without the Stripe SDK | Plain HMAC-SHA256 per Stripe's documented scheme keeps the dependency surface at three packages |
| Custody | Privy embedded self-custodial Stellar wallets (Tier 2: address derivation + raw Ed25519 sign) | Interfaces in `src/privy/`; implementation lands with D3 |
| Fiat edges | Bridge (on-ramp EUR→EURC, off-ramp EURC→SEPA) — both pending written confirmation; fallback Circle Mint | Client stub in `src/bridge/` |

## Module breakdown

| Module | Path | Status | Grows into |
|---|---|---|---|
| Stripe webhook intake — HMAC signature verification + typed `DonationEvent` parsing | `src/stripe/` | Stub, tested | D1 |
| Bridge fiat-edge client — on-ramp virtual accounts + transfer status, injected `fetch`, discriminated-union results | `src/bridge/` | Stub, tested | D1 / D5 |
| Horizon listener + memo codec — payment stream, EURC filtering on code + issuer, 28-byte-guarded `oc:<donationId>` memos | `src/stellar/` | Stub, tested | D1 / D2 |
| Privy custody layer — wallet pregeneration, ownership assignment, email-OTP handoff, rawSign glue, balance read | `src/privy/` | Typed interfaces | D3 |
| Allocation ledger — binds each donation to its on-chain references | `src/ledger/` | Planned — T1 (D2) | D2 |
| Traceability pages — donor status URL + public per-initiative pages with Stellar Expert links | `src/web/` | Planned — T1/T2 | D2 / D4 |
| Payout flow — foundation-approved, MFA-gated Stellar payments + off-ramp orchestration | `src/payouts/` | Planned — T2/T3 | D5 / D7 |

## Planned repository tree

`[x]` exists today, `[ ]` is planned, tagged with the tranche and
deliverable that lands it.

```
stellar-donation-rails/
├── [x] README.md
├── [x] ARCHITECTURE.md
├── [x] TECHNICAL.md
├── [x] LICENSE                      Apache-2.0
├── [x] .env.example                 placeholders only, never real values
├── src/
│   ├── [x] stripe/                  webhook stub → full checkout + webhook intake (T1, D1)
│   ├── [x] bridge/                  fiat-edge client stub → on-ramp EUR→EURC (T1, D1),
│   │                                off-ramp EURC→SEPA (T2, D5) — both pending written confirmation
│   ├── [x] stellar/                 listener + memo stub → full tx layer: trustlines,
│   │                                construction, Horizon submission (T1, D1/D2)
│   ├── [x] privy/                   typed interfaces → foundation-owned custody layer (T2, D3)
│   ├── [ ] ledger/                  allocation ledger: donation ↔ on-chain references (T1, D2)
│   ├── [ ] web/                     donor status URL (T1, D2) + public traceability pages (T2, D4)
│   └── [ ] payouts/                 foundation-approved, MFA-gated payouts + off-ramp (T2, D5 · T3, D7)
├── [ ] e2e/                         end-to-end suite against testnet fixtures (T2, D4)
├── [ ] .github/workflows/           public CI — deliberately arrives with D4, which promises it
└── docs/
    ├── [x] deliverables/            D1–D8, matching the submission
    └── [x] evidence/                MILESTONE-N.md reports + artifacts, appended per tranche
```

## Interfaces & data model

The typed boundary objects the tranches grow around — see each file's
header comment for the design constraints it commits to:

- **`DonationEvent`** (`src/stripe/webhook.ts`) — the verified fiat entry
  point: `donationId` (from checkout-session metadata), session id, amount
  in minor units, currency, timestamp. Produced only after HMAC
  verification passes.
- **`oc:<donationId>` memo codec** (`src/stellar/memo.ts`) — the donation ↔
  transaction binding. `MEMO_TEXT` is capped at 28 *bytes*; encoding is
  UTF-8-byte-guarded, decoding is strict (no coercion).
- **`TracedPayment`** (`src/stellar/horizon-listener.ts`) — a payment on
  the public ledger: tracked asset (code **and** issuer checked), from/to,
  decimal-string amount (never parsed to float), tx hash, Stellar Expert
  deep link, decoded `donationId` where the memo carries one. Payments
  without an `oc:` memo (e.g. on-ramp delivery legs constructed by the
  provider) are correlated through the provider's transfer records instead.
- **`BridgeResult<T>` / `BridgeClient`** (`src/bridge/client.ts`) —
  discriminated-union results (`http` / `network` / `parse` / `config`),
  injected `fetch`, idempotency keys on creation calls.
- **Privy custody interfaces** (`src/privy/wallets.ts`) — the custody
  ordering is encoded in the types: `PregeneratedWallet` (no funds may be
  routed) vs `OwnedFoundationWallet` (the only state fund-routing and
  signing accept); `FoundationSession` (live email-OTP session, required
  for any signature); `StellarRawSigner` (signs a 32-byte tx hash under
  the foundation's authority); `WalletBalanceReader` (Horizon-sourced
  balances). Interfaces only — Privy's Stellar support is raw-sign, so
  there is no transaction API to stub, and faking the signing path would
  misstate what exists.

## Testing

`npm install && npm test && npm run typecheck`

- **Offline by construction.** Transports (`fetch`), clocks, and stream
  handlers are injected; nothing talks to Stripe, Bridge, Privy, or
  Horizon. Tests feed fixture JSON / fixture Horizon records into pure
  functions.
- **Fixtures are inert.** Stellar addresses in fixtures are valid ed25519
  strkeys derived deterministically from labeled seeds — unfunded,
  regenerable, never real accounts. Secrets in fixtures are labeled
  not-real.
- **What arrives later:** the automated e2e suite against testnet runs in
  public CI from D4 — deliberately, because D4 is the deliverable that
  promises it.

## Security & key management

The custody model in operational terms:

- **Key material.** Wallet keys are generated inside a TEE (AWS Nitro
  Enclaves) and Shamir-split into an auth share and an enclave share;
  the full key exists only transiently inside the enclave during signing.
  Neither share alone yields the key. This is Privy's documented
  architecture; we state it as their claim, audited under their SOC 2 —
  not as our own cryptographic proof.
- **Who can sign.** Wallets are strictly user-owned by the foundation:
  producing a signature requires the foundation's live authenticated
  session (email OTP). OpenCharities holds no signer key, no owner key,
  and has no interface through which its server alone can sign —
  `src/privy/wallets.ts` deliberately defines none.
- **Ordering guarantee.** A pregenerated wallet answers to the app's
  server until ownership is assigned. Funds are routed only to
  `OwnedFoundationWallet` addresses — assignment strictly precedes first
  EURC delivery, encoded in the interface types.
- **Payout approval.** Every outgoing payment is approved by the
  foundation in the white-label UI, MFA-gated on the approval action.
  OpenCharities constructs and submits transactions but cannot approve
  them.
- **Server-side guardrails are soft by design.** Privy's policy engine
  does not cover Stellar, so destination allowlists and amount checks live
  in our backend. A foundation exporting its key and bypassing us moves
  *its own money* — that possibility is the self-custody position, not a
  hole in it.
- **Honest caveats.** Lost email access is the hardest recovery case
  (mitigations: board key quorums / organization users — Privy
  Enterprise, written answers pending). The "shared control ≠ control"
  MiCA reading awaits Dutch counsel sign-off. Both are tracked openly in
  [ARCHITECTURE.md](ARCHITECTURE.md#regulatory-posture).
- **Secrets hygiene.** No real values are ever committed; `.env.example`
  is placeholders only and `.env*` is gitignored. Stripe webhooks are
  verified with HMAC-SHA256 over the raw body and constant-time digest
  comparison, with timestamp tolerance enforced in both directions, before
  any payload is trusted.
