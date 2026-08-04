# stellar-donation-rails

![Status: Pre-build](https://img.shields.io/badge/Status-Pre--build-orange)
![Network: Testnet-target](https://img.shields.io/badge/Network-Testnet--target-blue)
![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue)
![SCF: Build submission](https://img.shields.io/badge/SCF-Build_submission-black)

## What is this

The Stellar rails for an existing donation platform. OpenCharities
([opencharities.com](https://opencharities.com)) is a proof-verified giving
platform whose first donation rail is already built and e2e-tested in sandbox
on other infrastructure (Globadyme → Monerium → Gnosis Safe on Polygon); this
repository is where that rail — fiat collection through stablecoin settlement
to milestone-based disbursement — is rebuilt on Stellar for the SCF Build.

The repository was created for the SCF submission: what exists today is the
architecture documentation and three typed, tested integration stubs; the
Stellar code lands here tranche by tranche, with evidence appended per
deliverable. Nothing here implies a working Stellar rail that does not exist
yet; the badges state the current status.

**Team:** the same two-person founding team — Thijs van Holthuijsen
(product/engineering) and Jelle (regulatory/MiCAR) — built and e2e-tested the
current Globadyme/Monerium/Gnosis rail.

## Why it exists

**The problem:** donation traceability dies at the bank transfer. A donor
gives, the money enters a charity's bank account, and every hop after that —
which project, which supplier, which outcome — is invisible and unverifiable.
Proof of impact is exactly the part the current rails cannot carry.

**Why Stellar:**

- **EURC/USDC settlement** — donations settle in regulated, fiat-backed
  stablecoins with sub-cent fees and ~5 second finality, so a €5 gift and a
  €50k transfer cost effectively the same.
- **Stellar Expert public verifiability** — every on-chain hop is openable by
  anyone, no OpenCharities account required.
- **SDP compatibility** — the per-organizer wallet model is deliberately
  compatible with the Stellar Disbursement Platform as initiative counts and
  payout geographies grow.
- **Anchor off-ramps** — the anchor network plus Bridge off-ramp paths (card
  spend, local rails; D6) extend reach to organizers where card
  infrastructure alone does not.

What this adds that existing Stellar giving and disbursement projects do not:
fiat-invisible donor UX plus milestone-gated disbursement plus public
per-initiative trace pages, operated by an existing platform with signed
charities.

## Core principles

Quoted verbatim from [ARCHITECTURE.md](ARCHITECTURE.md#principles), which is
the single source for these:

> - **Invisible blockchain.** The donor pays fiat; conversion to EURC/USDC
>   happens silently; the recipient sees local currency or a stablecoin
>   balance. No donor or organizer touches a wallet, seed phrase, gas, or the
>   word "crypto." The flow is invisible; the ecosystem choice is not — the
>   platform openly builds on and credits Stellar.
> - **Custody with a regulated third party — deliberate, not a compromise.**
>   Outsourcing custody keeps MiCAR CASP registration, an EMI licence,
>   fund-safeguarding obligations, and direct KYC/AML liability off
>   OpenCharities (decision locked 2026-07-09).
> - **Genuine on-chain footprint.** Traceability is only claimed where a real
>   public-ledger transaction exists. Any hop not yet confirmed to be public is
>   marked pending in this document, not asserted.
> - **No own stablecoin, ever.** Donations settle in existing stablecoins
>   (EURC/USDC); the blockchain layer stays backend-only in phase 1.
> - **Decided vs proposed, kept separate.** Anything not explicitly decided is
>   labelled pending or proposed, here and in every reviewer-facing surface.

## Architecture

The M1 (donation acceptance on-chain) and M2 (disbursement and spending)
flows — M2 being the milestone-based disbursement the abstract differentiates
on:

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
  │  milestone approved → release instruction                       [M2]
  ▼
Segregated organizer wallet (one per organizer)
  │    [public-ledger transfers between custodied wallets: PENDING
  │     Bridge confirmation — see "Bridge dependency status" below]
  ▼
Bridge off-ramp: Visa card spend · withdrawal to local payment rails
```

Bridge converts and custodies; it does not make donations traceable. What
this award funds is the Stellar-side product — Horizon ingestion and
independent on-chain confirmation, the memo binding convention, the
traceability ledger and public per-initiative pages, and the
milestone-disbursement flow — plus migrating a working donation platform's
full rail onto Stellar.

Full outline with sequences, the decided-vs-pending split, and the regulatory
posture: [ARCHITECTURE.md](ARCHITECTURE.md). Visual version:
[opencharities.com/stellar-architecture](https://opencharities.com/stellar-architecture).

## Module breakdown

| Module | Path | Status | Grows into |
|---|---|---|---|
| Stripe webhook intake — HMAC signature verification + typed `DonationEvent` parsing, no Stripe SDK | `src/stripe/` | Stub, tested | D1 |
| Bridge API client — virtual accounts + transfer status, injected `fetch`, discriminated-union results | `src/bridge/` | Stub, tested | D1 / D2 |
| Horizon listener + memo codec — payment stream, EURC/USDC filtering on code + issuer, 28-byte-guarded `oc:<donationId>` memos | `src/stellar/` | Stub, tested | D3 / D5 |
| Allocation ledger — binds each donation to its on-chain references | `src/ledger/` | Planned — Tranche 1 (D3) | D3 |
| Traceability pages — public per-initiative pages with Stellar Expert links | `src/web/` | Planned — Tranche 2 (D5) | D5 |
| Disbursement flow — milestone approval → release → confirmed on-chain transfer | `src/disbursement/` | Planned — Tranche 2/3 (D4, D8) | D4 / D8 |

Run the stubs' checks: `npm install && npm test && npm run typecheck`. Tests
are offline by construction — transports and clocks are injected; nothing
talks to Stripe, Bridge, or Horizon.

## Deliverables

Nine deliverables across three tranches. Titles and "Done when" lines are
verbatim from the SCF Build submission; per-deliverable detail (scope, dates,
budgets) is in [docs/deliverables/](docs/deliverables/). Evidence lands in
[docs/evidence/](docs/evidence/) as each deliverable completes — that folder
is pre-created and currently empty, because no deliverable has completed yet.

| # | Deliverable | Tranche | Done when | Evidence |
|---|---|---|---|---|
| 1 | Stripe → Bridge donation on-ramp: fiat in, EURC/USDC settlement | 1 | recorded demo of a sandbox donation arriving as EURC/USDC in the Foundation's Bridge wallet; conversion record and resulting Stellar transaction hash published in the repository README. | [none yet](docs/evidence/) |
| 2 | Segregated initiative wallets: organizer onboarding via Bridge | 1 | organizer (e.g., a pilot initiative) onboarded and receiving a Foundation transfer to their own Stellar address, visible as a Stellar transaction (explorer link published); wallet addresses documented in the repository. | [none yet](docs/evidence/) |
| 3 | Donation traceability ledger: gift-to-wallet visibility | 1 | demo showing a donation's full chain (Stripe payment, EURC conversion, wallet transfer) with transaction references, accessible at a shareable status URL for reviewers. | [none yet](docs/evidence/) |
| 4 | End-to-end flow on testnet: donation to disbursement | 2 | video walkthrough of the complete flow; testnet transaction links published (explorer). | [none yet](docs/evidence/) |
| 5 | Public traceability pages: donations visible on Stellar Expert | 2 | public page live showing an initiative's testnet transactions end-to-end; automated e2e test suite passing in public CI (run link published in the repository). | [none yet](docs/evidence/) |
| 6 | Off-ramp integration: spend and withdraw (sandbox) | 2 | sandbox off-ramp executed and documented, including the on-chain leg with explorer link. | [none yet](docs/evidence/) |
| 7 | Mainnet cutover: production settlement and wallet engineering | 3 | first real donation settles as EURC/USDC in the Foundation's mainnet wallet; transaction hash published. | [none yet](docs/evidence/) |
| 8 | Live pilot disbursements: OpenCharities Foundation initiatives on mainnet | 3 | mainnet transaction hashes for Foundation-to-initiative disbursements; live public traceability page per pilot initiative. | [none yet](docs/evidence/) |
| 9 | Donor-facing launch and monitoring: full production donation experience | 3 | live checkout on opencharities.com routing donations onto Stellar mainnet (e.g., first 25 donations verifiable on Stellar Expert); 14-day post-launch monitoring report delivered as a closing artifact by week 18 (early Jan 2027). | [none yet](docs/evidence/) |

Tranche→milestone map, as mapped in the submission's Product & Services
section: Tranches 1+2 = Milestone 1 (donation acceptance on-chain), Tranche 3
= Milestone 2 (disbursement and spending); M3 (SDP / MoneyGram / Privy) =
follow-up SCF rounds. Timeline anchors and the evidence process:
[docs/deliverables/README.md](docs/deliverables/README.md).

## Planned repository tree

What this repository grows into by Tranche 3. `[x]` exists today, `[ ]` is
planned, tagged with the tranche and deliverable that lands it.

```
stellar-donation-rails/
├── [x] README.md
├── [x] ARCHITECTURE.md
├── [x] LICENSE                      Apache-2.0
├── [x] .env.example                 placeholders only, never real values
├── src/
│   ├── [x] stripe/                  webhook stub → full checkout + webhook intake (T1, D1)
│   ├── [x] bridge/                  client stub → virtual accounts, organizer KYB (T1, D1/D2),
│   │                                off-ramp paths (T2, D6)
│   ├── [x] stellar/                 listener + memo stub → ingestion pipeline (T1–T2, D3/D5)
│   ├── [ ] ledger/                  allocation ledger: donation ↔ on-chain references (T1, D3)
│   ├── [ ] disbursement/            milestone release flow (T2, D4 · T3, D8)
│   └── [ ] web/                     public traceability pages (T2, D5)
├── [ ] e2e/                         end-to-end suite against testnet fixtures (T2, D5)
├── [ ] .github/workflows/           public CI — deliberately arrives with D5, which promises it
└── docs/
    ├── [x] deliverables/            D1–D9, verbatim from the submission
    └── [x] evidence/                empty now; artifacts appended per completed deliverable
```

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

## Follow-up rounds (M3)

These are scoped as ecosystem direction, not graded deliverables in this Build:

- **Stellar Disbursement Platform** — Open-source bulk payout management
  built by SDF: CSV batch disbursements, role-based approval, auto-created
  recipient wallets. Our per-organizer wallet model is deliberately
  SDP-compatible; adoption is planned as initiative counts and payout
  geographies grow.
- **MoneyGram** — Physical cash-out at 300K+ locations in 180+ countries,
  extending the off-ramp to organizers in regions without reliable banking
  infrastructure. Reach we are building toward in specific corridors.
- **Privy embedded wallets** — Self-custodial embedded wallets as a
  complementary option to Bridge custody: potentially preferred for
  individual organizers, internal NGO projects, or regions where Bridge
  coverage is limited.

## License + open-source statement

[Apache-2.0](LICENSE), copyright OpenCharities Foundation, from day one — not
"a plan to open-source later." All donation-rail code built under the SCF
Build award lands in this public repository, including any future Soroban
contracts. Evidence artifacts (transaction hashes, explorer links, CI runs,
and — where a sandbox leg is not on a public chain — raw Bridge API records)
are published here as well, so completion of each deliverable is checkable
from this repository alone.
