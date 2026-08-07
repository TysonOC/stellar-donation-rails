# stellar-donation-rails

![Status: Pre-build](https://img.shields.io/badge/Status-Pre--build-orange)
![Network: Testnet-target](https://img.shields.io/badge/Network-Testnet--target-blue)
![License: Apache--2.0](https://img.shields.io/badge/License-Apache--2.0-blue)
![SCF: Build submission](https://img.shields.io/badge/SCF-Build_submission-black)

End-to-end traceable donation infrastructure for OpenCharities
([opencharities.com](https://opencharities.com)). Donors give in fiat; every
euro moves as EURC on Stellar; the blockchain is invisible to donors and
charities alike. OpenCharities' first donation rail is already built and
e2e-tested in sandbox on other infrastructure (Globadyme → Monerium → Gnosis
Safe on Polygon); this repository is where that rail — fiat collection
through stablecoin settlement to foundation-approved payout — is rebuilt on
Stellar for the SCF Build.

The repository was created for the SCF submission: what exists today is the
documentation and typed, tested integration stubs; the Stellar code lands
here tranche by tranche, with evidence appended per deliverable. Nothing
here implies a working Stellar rail that does not exist yet; the badges
state the current status.

**Team:** the same two-person founding team — Thijs van Holthuijsen
(product/engineering) and Jelle (regulatory/MiCAR) — built and e2e-tested
the current rail.

**Docs index**

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Principles, custody model, flow sequences, partner status, regulatory posture |
| [TECHNICAL.md](TECHNICAL.md) | Stack, module breakdown, interfaces, testing, security & key management in depth |
| [docs/deliverables/](docs/deliverables/) | One file per deliverable D1–D8: scope, verification, target date |
| [docs/evidence/](docs/evidence/) | Per-tranche delivery reports (`MILESTONE-N.md`) + artifacts; empty until the first deliverable completes |
| [opencharities.com/stellar-architecture](https://opencharities.com/stellar-architecture) | Public visual version of the architecture |

## Architecture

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

Custody is the core of the design: **Privy embedded self-custodial Stellar
wallets, owned by the foundations themselves.** A foundation is onboarded
via KYB, a Stellar wallet is pregenerated for it, ownership is assigned to
the foundation **before any funds land**, and the foundation signs in with
an email code inside OpenCharities' white-label UI. Payouts execute only
with the foundation's own approval, MFA-gated. OpenCharities holds no
signer key at any point. Full custody model and sequences:
[ARCHITECTURE.md](ARCHITECTURE.md).

### Stellar integration specifics

Privy supplies key management and raw Ed25519 signing; **everything
Stellar-native is built by us and lands in this repository**:

- **Native accounts and payments** — every wallet is a native Stellar
  account; every Foundation → organizer transfer is a native Stellar
  payment. No internal-ledger hops anywhere in the wallet leg.
- **Transaction construction + submission** — payments built with
  `@stellar/stellar-sdk` (sequence numbers, fees, memos), hashes signed via
  Privy raw-sign under the foundation's authority, envelopes submitted via
  Horizon (`src/privy/`, `src/stellar/`).
- **EURC trustlines** — changeTrust to Circle's EURC issuer during wallet
  setup; sponsored reserves planned for organizer wallets so organizers
  never hold XLM.
- **Memo convention** — `MEMO_TEXT` `oc:<donationId>`, 28-byte-guarded,
  binding each on-chain transfer to its donation record
  (`src/stellar/memo.ts`).
- **Horizon stream ingestion** — per-account payment streaming with asset
  filtering on code + issuer, our independent read of the public ledger
  (`src/stellar/horizon-listener.ts`); balance reads from Horizon, never
  from a partner ledger.
- **Public verifiability** — Stellar Expert deep links per confirmed hop on
  the donor status URL and per-initiative traceability pages.

## One donation, end to end

The walkthrough a reviewer should test the design against:

1. A donor gives €25 to a dementia-care initiative on opencharities.com —
   iDEAL via Stripe checkout. A donation record with `donationId` is
   created from the verified webhook.
2. The on-ramp converts the euros to EURC on Stellar, delivered to the
   Foundation's own self-custodial wallet address. Our Horizon listener
   sees the payment land on the public ledger and binds it to the donation
   record.
3. OpenCharities constructs a native Stellar payment — €25 EURC, memo
   `oc:<donationId>` — from the Foundation wallet to the initiative
   organizer's wallet. The foundation approves it in the white-label UI
   (MFA-gated); its approval produces the signature; we submit via Horizon.
4. The donor's status URL and the initiative's public traceability page
   now link the real transaction on Stellar Expert — verifiable by anyone,
   no OpenCharities account required.
5. The organizer cashes out: Stellar-source EURC → EUR SEPA to the
   foundation's verified IBAN, again foundation-approved.

**Could this work without Stellar?** Not as designed. Steps 2–4 are the
product: the settlement asset (EURC), the custody objects (native Stellar
accounts owned by the foundations), the donation binding (a text memo on a
native payment), and the verifiability claim (any donor can open the hop on
a public explorer) are all Stellar constructs. Remove Stellar and what
remains is the bank-transfer status quo this exists to replace — sub-cent
fees and ~5s finality are also what make a €5 gift economically viable,
which EVM rails could not reach at micro-donation scale.

## Security & key management

- **Foundation-owned keys.** Wallet keys are sharded (Privy: auth share +
  TEE enclave share), reconstituted only inside a trusted execution
  environment during signing. Signatures for a user-owned wallet require
  the foundation's live authenticated session; neither OpenCharities nor
  Privy can sign unilaterally.
- **Ownership before funds.** Pregenerated wallets are assigned to the
  foundation before any EURC is routed to them — enforced in the type
  system of the custody interfaces (`src/privy/wallets.ts`), not just in
  process.
- **MFA-gated payouts.** Every outgoing payment is approved by the
  foundation in the white-label UI with MFA on the approval.
- **No secrets in this repository.** `.env.example` carries placeholders
  only; webhook signatures are verified (HMAC-SHA256, constant-time
  comparison) before any payload is trusted.

Detail, including the honest caveats: [TECHNICAL.md](TECHNICAL.md#security--key-management)
and [ARCHITECTURE.md](ARCHITECTURE.md#custody-model--foundation-owned-self-custody).

## Deliverables

Eight deliverables across three tranches; 4-month timeline, kickoff (T0)
1 Sept 2026 upon award approval. Titles and verification measures match the
SCF Build submission; budget figures live in the submission and are
deliberately not mirrored in this public repository. Per-deliverable
detail: [docs/deliverables/](docs/deliverables/).

| Deliverable | Tranche | Date | Verification |
|---|---|---|---|
| **D1** — Fiat donation rail: Stripe checkout → EUR → EURC on Stellar (sandbox), delivered to the Foundation's Stellar address | 1 — MVP | week 3 · 22 Sept 2026 | recorded demo + conversion record + resulting tx reference in this repo |
| **D2** — Stellar transaction layer + donation traceability ledger: EURC trustlines, memo conventions, Horizon tx construction/submission; ledger binding each donation to its on-chain references; donor-facing status URL | 1 — MVP | week 6 · 13 Oct 2026 | shareable status URL showing fiat-in → conversion → wallet with real tx references |
| **D3** — Privy embedded self-custodial Stellar wallets: foundation-owned custody layer (KYB onboarding, pregenerated wallet, ownership assignment before funds land, email-code sign-in, EURC trustline) | 2 — Testnet | week 9 · 3 Nov 2026 | recorded demo of a foundation user signing in with an email code and seeing an on-chain EURC balance; wallet address + Stellar Expert link published here |
| **D4** — End-to-end testnet flow: donation → EURC → Foundation Privy wallet → organizer Privy wallet (native Stellar payments), public per-initiative traceability pages with explorer links, automated e2e suite in public CI | 2 — Testnet | week 11 · 17 Nov 2026 | video walkthrough + testnet explorer links + CI run link |
| **D5** — Off-ramp: Stellar-source EURC → EUR SEPA, foundation-approved (MFA-gated), sandbox | 2 — Testnet | week 12 · 24 Nov 2026 | sandbox off-ramp executed and documented, including the on-chain leg |
| **D6** — Mainnet cutover: production wallet provisioning + ownership assignment, production Stripe settlement + on-ramp config, cutover/rollback engineering | 3 — Mainnet | week 14 · 8 Dec 2026 | first real donation settles as EURC in the Foundation's own mainnet wallet; tx hash published |
| **D7** — Live pilot disbursements: milestone-based, Foundation-signed Stellar payments to pilot initiative wallets (e.g., Dutch dementia-care charity + Namibia initiative) | 3 — Mainnet | week 15 · 15 Dec 2026 | mainnet tx hashes + live public traceability page per pilot initiative |
| **D8** — Donor-facing launch + monitoring: production donation experience (one-off + recurring) + foundation dashboard | 3 — Mainnet | launch week 16 · 22 Dec 2026 | e.g., first 25 donations verifiable on Stellar Expert; 14-day monitoring report by week 18 |

Tranche gates: Tranche 1 = MVP running end-to-end in sandbox by week 6
(13 Oct 2026); Tranche 2 = testnet phase complete by week 12 (24 Nov 2026);
Tranche 3 = mainnet launch week 16 (22 Dec 2026), monitoring report week
18. Week offsets from T0 are the commitment; calendar dates assume the
1 Sept kickoff.

## Evidence

[docs/evidence/](docs/evidence/) is pre-created and currently empty — no
deliverable has completed. As each tranche delivers, it gains a
`MILESTONE-N.md` report mapping every deliverable in that tranche to its
status and evidence: transaction hashes, Stellar Expert / testnet explorer
links, demo recordings, CI run links. Each deliverable's file under
[docs/deliverables/](docs/deliverables/) links the same artifacts, so
completion is checkable from this repository alone. The pattern is
documented in [docs/evidence/README.md](docs/evidence/README.md).

## Partner status

Stated plainly so reviewers can hold us to it:

- **Decided:** Privy as the custody layer (embedded self-custodial Stellar
  wallets, strictly user-owned by each foundation — decision 2026-08-05);
  Stripe as the PSP (2026-07-21); Stellar as the chain, settling in EURC.
- **Pending written confirmation:** both Bridge fiat legs — the on-ramp
  (EUR → EURC on Stellar to an external Privy address) and the off-ramp
  (Stellar-source EURC → EUR SEPA). Bridge has confirmed in writing that it
  cannot *custody* Stellar wallets, which is what moved custody to Privy;
  its written answer on the fiat edges is awaited. Named fallback:
  **Circle Mint**, EURC's institutional issuer.

Neither pending edge changes what is on-chain: the wallets and every
transfer between them are native Stellar constructs regardless of which
provider serves the fiat edges. Full status including the Privy
Enterprise items: [ARCHITECTURE.md](ARCHITECTURE.md#partner-status).

## Follow-up rounds

Scoped as ecosystem direction, not graded deliverables in this Build:

- **Stellar Disbursement Platform** — SDF's open-source bulk payout rail;
  our per-initiative wallet model is deliberately SDP-compatible, and SDP
  adoption is planned as a follow-up SCF round as initiative counts and
  payout geographies grow.
- **MoneyGram cash-out corridors** — physical cash-out extending the
  off-ramp to organizers in regions without reliable banking
  infrastructure. Reach we are building toward in specific corridors.
- **Licensed-custody option for larger NGOs** — self-custody fits our
  Foundation and smaller foundations; larger NGOs that prefer a regulated
  custodian are a future milestone for when Bridge (or a comparable
  provider) supports Stellar custody.

## License + open-source statement

[Apache-2.0](LICENSE), copyright OpenCharities Foundation, from day one — not "a
plan to open-source later." All donation-rail code built under the SCF
Build award lands in this public repository, evidence artifacts included,
so completion of each deliverable is checkable from this repository alone.
