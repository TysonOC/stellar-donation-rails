# Technical reference

Stack, module layout, interfaces, testing discipline, and security model for
this repository. What the system *is* and *why* lives in
[ARCHITECTURE.md](ARCHITECTURE.md); this file covers how the code is built.

**Build status.** This repository is a scaffold: typed, tested integration
stubs and documentation. No wallet has been created, no Stellar transaction
has been built, signed, or submitted, and no donation has moved through it.
Everything marked "Planned" below is exactly that.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | `tsc --noEmit` is a first-class check |
| Runtime target | Node ≥ 20, ESM | WebCrypto used for HMAC — no crypto deps |
| Stellar | `@stellar/stellar-sdk` 16.x | The only runtime dependency |
| Tests | Vitest | Offline by construction (see Testing) |
| PSP | Payment service provider (e.g. Stripe) — webhook intake implemented without a vendor SDK | Plain HMAC-SHA256 per the documented scheme keeps the dependency surface at three packages |
| Custody | Embedded non-custodial Stellar wallets (e.g. Privy), created and owned by each organization; provider capability is address derivation + raw Ed25519 sign | Interfaces and signer-policy helpers in `src/privy/`; live implementation lands with D1/D4 |
| Fiat edges | Regulated on/off-ramp partner (e.g. Bridge) — the organization's own virtual account converts settled fiat to a stablecoin delivered to its own Stellar address; the reverse leg converts stablecoin from the organizer's own wallet into local fiat | Client stub in `src/bridge/` |
| Network config | API endpoint + network passphrase + stablecoin issuer, per environment | The only difference between testnet and mainnet; see `.env.example` |

## Module breakdown

| Module | Path | Status | Grows into |
|---|---|---|---|
| Payment-webhook intake — HMAC signature verification + typed `DonationEvent` parsing | `src/stripe/` | Stub, tested | D1 |
| Ramp-partner client — the organization's virtual account + transfer status, injected `fetch`, discriminated-union results | `src/bridge/` | Stub, tested | D1 / D2 / D5 |
| Settled-payment reader — per-account payment records, tracked-asset filtering on code + issuer, explorer deep links | `src/stellar/` | Stub, tested | D1 / D2 |
| Custody layer — organization-created wallets, email-code sign-in, signature collection, signer sets (multi-sig on organization wallets, a single approving owner on the pilot initiative wallets) | `src/privy/` | Typed interfaces + tested signer-policy helpers | D1 / D4 |
| Traceability ledger — reconciles each donation to its on-chain payment from ramp transfer records | `src/ledger/` | Planned — T2 (D3) | D3 |
| Traceability pages — donor status URL + public per-initiative pages with explorer links | `src/web/` | Planned — T2/T3 | D3 / D4 / D6 |
| Payment flow — Stellar transaction building, signature collection, submission with classified retry + off-ramp orchestration | `src/payments/` | Planned — T1/T2 | D2 / D5 |
| Organization onboarding + accountability reporting | `src/onboarding/` | Planned — T2/T3 | D4 / D7 |

## Planned repository tree

`[x]` exists today, `[ ]` is planned, tagged with the tranche and deliverable
that lands it.

```
stellar-donation-rails/
├── [x] README.md
├── [x] ARCHITECTURE.md
├── [x] TECHNICAL.md
├── [x] LICENSE                      Apache-2.0
├── [x] .env.example                 placeholders only, never real values
├── src/
│   ├── [x] stripe/                  webhook stub → full checkout + webhook intake (T1, D1)
│   ├── [x] bridge/                  ramp-client stub → fiat-in via the organization's own
│   │                                virtual account (T1, D1), fiat-out from the organizer's
│   │                                own wallet (T1, D2 · T2, D5)
│   ├── [x] stellar/                 payment-reader stub → full tx layer: trustlines,
│   │                                construction, submission (T1, D1/D2)
│   ├── [x] privy/                   custody interfaces + signer helpers → organization-created
│   │                                wallets, email-code sign-in, signature collection (T1/T2, D1/D4)
│   ├── [ ] ledger/                  traceability ledger: donation ↔ on-chain payment (T2, D3)
│   ├── [ ] web/                     donor status URL (T2, D3) + public traceability pages
│   │                                (T2, D4 · T3, D6)
│   ├── [ ] payments/                transaction building, signature collection, submission,
│   │                                off-ramp (T1, D2 · T2, D5)
│   └── [ ] onboarding/              organization onboarding: KYB → the organization's own
│                                    wallet → live donation page (T2, D4)
│                                    + accountability reporting (T3, D7)
├── [ ] e2e/                         end-to-end suite against testnet fixtures (T2, D5)
├── [ ] .github/workflows/           public CI — arrives with D5, the first deliverable that
│                                    needs the whole flow to run unattended
└── docs/
    ├── [x] deliverables/            D1–D7, matching the submission
    └── [x] evidence/                MILESTONE-N.md reports + artifacts, appended per tranche
```

## Interfaces & data model

The typed boundary objects the tranches grow around — see each file's header
comment for the design constraints it commits to:

- **`DonationEvent`** (`src/stripe/webhook.ts`) — the verified fiat entry
  point: `donationId` (from checkout-session metadata), session id, amount in
  minor units, currency, timestamp. Produced only after HMAC verification
  passes.
- **`SettledPayment`** (`src/stellar/payments.ts`) — a payment on the public
  ledger: tracked asset (code **and** issuer checked), from/to,
  decimal-string amount (never parsed to float), transaction hash, operation
  id (the ingestion idempotency key) and a Stellar Expert deep link.
  Deliberately carries no donation reference: the payment is a plain payment
  with no memo convention on it, and the donation ↔ payment binding is made
  in our ledger (D3) against the ramp partner's transfer records.
- **`BridgeResult<T>` / `BridgeClient`** (`src/bridge/client.ts`) —
  discriminated-union results (`http` / `network` / `parse` / `config`),
  injected `fetch`, idempotency keys on creation calls.
- **Custody interfaces** (`src/privy/wallets.ts`) — `WalletAuth`
  (email-code sign-in producing a short-lived `WalletSession`),
  `WalletCreation` (`createWallet` takes the owner's session, so a wallet
  cannot exist before its owner does — there is deliberately no server-only
  creation call), `StellarSignatureCollector` (one signer's approval → one
  Ed25519 signature over the 32-byte transaction hash), `WalletSignerModel`
  (`organization` or `pilot_initiative` — carried on the wallet and fixed at
  creation), `MultisigPolicy` / `MultisigConfiguration` (the named signer set
  and the `setOptions` operation that applies it), and `WalletBalanceReader`
  (balances read from the public ledger).
- **Signer-policy helpers** (`src/privy/wallets.ts`, implemented and tested)
  — `validateSignerPolicy` validates a signer set against the wallet's own
  model: on an `organization` wallet it rejects a set any single signer could
  satisfy alone, on a `pilot_initiative` wallet a single approving signer is
  the intended arrangement and passes. The structural checks — duplicate
  signers, out-of-range weights, unreachable thresholds — apply to both.
  `validateMultisigPolicy` is the organization rule on its own.
  `hasSufficientSignatures` applies the network's own rules (unknown signers
  count for nothing, a repeated signer counts once) so an envelope is never
  submitted that Stellar would reject as underweight, whichever model the
  wallet runs; `minimumSignerCount` and `totalSignerWeight` back all of it.

The submission path those interfaces feed (lands with D1/D2, orchestrated
from `src/payments/` in D2/D5) is deliberately narrow: one writer per source
account loads the sequence number, builds a time-bounded envelope with a fee
above the current base fee, collects a signature from each named signer over
the 32-byte hash until the threshold is met, and submits. Failures are
classified rather than retried blindly — `tx_bad_seq` reloads and rebuilds
(and the rebuilt transaction is re-approved, never carried over),
`tx_insufficient_fee` rebuilds at a higher fee, `tx_too_late` rebuilds with
fresh time bounds, and a submission timeout is resolved by looking the
transaction hash up before anything is submitted again, so a payment cannot
be duplicated by a retry.

## Testing

`npm install && npm test && npm run typecheck`

- **Offline by construction.** Transports (`fetch`), clocks, and stream
  handlers are injected; nothing talks to a PSP, the ramp partner, the wallet
  provider, or the Stellar network. Tests feed fixture JSON and fixture
  ledger records into pure functions.
- **Fixtures are inert.** Stellar addresses in fixtures are valid ed25519
  strkeys derived deterministically from labeled seeds — unfunded,
  regenerable, never real accounts. Secrets in fixtures are labeled not-real.
- **What arrives later:** the automated e2e suite against testnet runs in
  public CI from D5 — deliberately, because D5 is the first deliverable that
  needs the whole flow to run unattended.

## Security & key management

The custody model in operational terms:

- **Key material.** Wallet keys are generated inside a TEE (AWS Nitro
  Enclaves) and Shamir-split into an auth share and an enclave share; the
  full key exists only transiently inside the enclave during signing. Neither
  share alone yields the key. This is the wallet provider's documented
  architecture; we state it as their claim, audited under their SOC 2 — not
  as our own cryptographic proof.
- **Who can sign.** Wallets are owned by the organization that created them:
  producing a signature requires a signer's live authenticated session
  (email code). OpenCharities holds no signer key and has no interface
  through which its server alone can sign — `src/privy/wallets.ts`
  deliberately defines none.
- **Creation ordering.** `createWallet` requires the owner's live session, so
  there is no window in which a wallet exists under OpenCharities' control
  and is later handed over. Trustline setup and the signer set are likewise
  owner-signed operations.
- **Approval, per signer model.** On **organization wallets** — the
  OpenCharities Foundation now, other foundations and organizations as they
  onboard — several named signers must approve before a payment leaves.
  Stellar enforces the threshold at the network level; our code refuses to
  submit below it and refuses to configure an organization policy one signer
  could satisfy alone. The **two pilot initiative wallets start with a single
  approving owner**: the same non-custodial position and the same
  network-enforced threshold check, met by one approval. `signerModel` is set
  at wallet creation and decides which rule `validateSignerPolicy` applies.
- **Server-side guardrails are soft by design.** The wallet provider's policy
  engine does not cover Stellar, so destination allowlists and amount checks
  live in our backend. An organization that exports its key and bypasses us
  moves *its own money* — that possibility is the non-custodial position, not
  a hole in it.
- **Honest caveats.** Lost access to a signer's email is the hardest recovery
  case. On an organization wallet the multi-sig signer set is what keeps a
  single lost signer from freezing the funds, and signer rotation is an
  owner-signed `setOptions` operation. That mitigation does not apply while a
  pilot initiative wallet has a single approving owner, where that one signer
  losing access is a real failure mode — one of the reasons the pilot is
  deliberately small and hand-run, and a reason an initiative moves to
  multiple signers as it formalizes. The "shared control ≠
  control" MiCA reading awaits
  Dutch counsel sign-off, tracked openly in
  [ARCHITECTURE.md](ARCHITECTURE.md#regulatory-posture).
- **Secrets hygiene.** No real values are ever committed; `.env.example` is
  placeholders only and `.env*` is gitignored. Payment webhooks are verified
  with HMAC-SHA256 over the raw body and constant-time digest comparison,
  with timestamp tolerance enforced in both directions, before any payload is
  trusted.
