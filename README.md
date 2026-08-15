# stellar-donation-rails

![Status: Scaffold](https://img.shields.io/badge/Status-Scaffold_and_stubs-orange)
![Network: Stellar mainnet](https://img.shields.io/badge/Network-Stellar_mainnet-blue)
![License: Apache--2.0](https://img.shields.io/badge/License-Apache--2.0-blue)
![SCF: Build submission](https://img.shields.io/badge/SCF-Build_submission-black)

Donation infrastructure for OpenCharities
([opencharities.com](https://opencharities.com)): donors pay in ordinary
fiat, the money arrives as a stablecoin in a wallet the receiving
organization owns itself, and every hop is a native Stellar payment anyone
can open on a public explorer.

**What this repository is today: a scaffold.** It holds the architecture
documentation, the deliverable plan of the SCF Build submission, and typed,
tested integration stubs — a payment-webhook verifier, a ramp-partner API
client, a settled-payment reader, and the custody interfaces. There is no
working Stellar rail here yet: no wallet has been created, no transaction
has been built, signed, or submitted, and no donation has moved. That is
what the award funds, and it lands here tranche by tranche with evidence
appended per deliverable. Nothing in this repository should be read as a
claim that something already runs.

**Scope: stablecoin and fiat, global by design.** Nothing in the
architecture is currency- or country-specific. The first two initiatives
are already in the Netherlands and in Namibia.

**Team:** a two-person founding team — Thijs van Holthuijsen
(product/engineering) and Jelle (regulatory) — who built and e2e-tested
OpenCharities' previous donation rail on other infrastructure, shipped and
proven there in the provider's sandbox. This repository is where that rail
is rebuilt on Stellar.

**Docs index**

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Principles, custody model, flow sequences, partner status, regulatory posture |
| [TECHNICAL.md](TECHNICAL.md) | Stack, module breakdown, interfaces, testing, security & key management in depth |
| [docs/deliverables/](docs/deliverables/) | One file per deliverable D1–D7: scope, measure, date, amount |
| [docs/evidence/](docs/evidence/) | Per-tranche delivery reports (`MILESTONE-N.md`) + artifacts; empty until the first deliverable completes |
| [opencharities.com/stellar-architecture](https://opencharities.com/stellar-architecture) | Public visual version of the architecture |

## Architecture

```
Donor (opencharities.com)
  │  ordinary fiat checkout — one-off and recurring
  ▼
Payment service provider (e.g. Stripe)                          (src/stripe/)
  │  settles the donation into the Foundation's own virtual
  │  account at the regulated on/off-ramp partner
  ▼
The Foundation's own virtual account (e.g. Bridge)              (src/bridge/)
  │  converts the incoming fiat into a stablecoin on Stellar and
  │  delivers it to an external Stellar address — the partner's
  │  custody does not currently support Stellar assets, which is
  │  why converted funds settle straight into an owned wallet
  ▼
The Foundation's own non-custodial Stellar wallet               (src/privy/)
  │  multi-sig: several named board signers approve before money
  │  leaves. Native Stellar payment, built and submitted by
  │  OpenCharities' own Stellar layer                          (src/stellar/)
  ▼
Initiative organizer's own non-custodial Stellar wallet
  │  non-custodial too; the two pilot initiative wallets start
  │  with a single approving owner
  ▼
Off-ramp: stablecoin out of the organizer's own wallet, through the
regulated and licensed ramp partner, into local fiat — global
```

Two properties define this design.

**The organizations own their wallets, and they create them themselves.**
An organization onboards through the OpenCharities platform, signs in with
an email code in a white-label UI, and its Stellar wallet is created under
its own account, with its own keys, from the first moment. OpenCharities
never pre-creates a wallet for an organization and never holds a key. How
many signatures a payment needs is a property of the wallet: **organization
wallets are multi-sig** — the OpenCharities Foundation now, other
foundations and organizations as they onboard — with several named signers
approving before money leaves, the way a two-signature bank mandate works.
The **two pilot initiative wallets start with a single approving owner**:
non-custodial in exactly the same way, with one signer, which is what a
small, individually led initiative can actually operate. An initiative
moves to multiple signers as it formalizes — single-signer is the same
non-custodial position, not a weaker one.

**The ramp partner never holds the money on-chain.** The Foundation holds
its own virtual account at the regulated partner. Fiat settled into that
account converts to a stablecoin and is paid out to an external Stellar
address: the partner's custody does not currently support Stellar assets,
which is why converted funds settle directly into the organization's own
non-custodial wallet. This on-ramp mechanism is confirmed with the partner
in writing (Aug 2026). The off-ramp is the documented route in the other
direction: from the organizer's own wallet, through the licensed partner,
into local fiat, anywhere the partner settles.

### Stellar work OpenCharities builds itself

The wallet provider supplies key management and raw Ed25519 signing.
**Everything Stellar-native is ours and lands in this repository:**

- **Trustlines.** A Stellar account cannot receive a non-native asset until
  it holds a trustline to that asset's issuer, so wallet setup includes a
  `changeTrust` operation — built by us, signed by the wallet's owner —
  before any address is handed to the ramp as a delivery target.
- **Transaction building.** Payments built with `@stellar/stellar-sdk`: the
  source account's sequence number is loaded and advanced per envelope
  (single writer per wallet, so two concurrent payouts cannot claim the same
  sequence), with time bounds and a fee above the current network base fee.
- **Signature collection.** The 32-byte transaction hash goes to each of the
  wallet's named signers for approval — several of them on a multi-sig
  organization wallet, one on a single-signer pilot initiative wallet — and
  the envelope is only submitted once the collected signature weight meets
  the account's threshold, the same arithmetic the network applies
  (`src/privy/wallets.ts`).
- **Submission.** Failures are classified rather than blindly retried:
  `tx_bad_seq` reloads the sequence and rebuilds, `tx_insufficient_fee`
  rebuilds at a higher fee, `tx_too_late` rebuilds with fresh time bounds,
  and a timeout is resolved by looking the transaction hash up before any
  resubmission — the same envelope is never submitted twice without first
  checking whether it already landed.
- **Reading settled payments back off the network.** Per-account payment
  reads with asset filtering on code **and** issuer — our own independent
  read of the public ledger, never a partner's balance report
  (`src/stellar/payments.ts`).
- **Reconciliation in our own ledger.** Every donation is reconciled to its
  on-chain payment in the platform ledger (D3), by matching the ramp
  partner's transfer records against the resulting Stellar payment. The
  correlation lives where it can be audited — our records next to the
  partner's — and the on-chain objects stay plain native payments carrying
  no reference of ours.
- **Network selection is configuration.** Testnet and mainnet differ by API
  endpoint, network passphrase (mixed into every transaction hash, so a
  mismatch produces a signature the network rejects) and stablecoin issuer
  account. All three are configuration. The aim is to bring the
  donation-to-Foundation-wallet leg to mainnet as early as possible inside
  Tranche 1; the automated platform built in Tranche 2 is proven on the test
  network, and Tranche 3 runs it in production with real donors — an
  operational step, not a rewrite.
- **Public verifiability.** Stellar Expert deep links per confirmed hop on
  the donor status view and the public per-initiative pages.

## One donation, end to end

The walkthrough a reviewer should test the design against:

1. A donor gives €25 to a dementia-care initiative on opencharities.com
   through an ordinary checkout. A donation record is created from the
   verified payment webhook.
2. The settled fiat lands in the Foundation's own virtual account at the
   ramp partner, converts to a stablecoin on Stellar, and is delivered into
   the Foundation's own non-custodial Stellar wallet. We read the payment
   off the public ledger ourselves and reconcile it to the donation in our
   ledger against the partner's transfer record.
3. OpenCharities builds a native Stellar payment from the Foundation's
   wallet to the initiative organizer's own wallet. The Foundation's wallet
   is multi-sig, so its named board signers approve — we can produce none of
   those signatures ourselves. We submit the envelope.
4. The donor's status view and the initiative's public page link the real
   transaction on a public explorer — verifiable by anyone, no
   OpenCharities account required.
5. The organizer cashes out when it wants to: stablecoin leaves its own
   wallet on its own signer's approval — one signer on the pilot initiative
   wallets — and the licensed ramp partner converts it into local fiat.

**Could this work without Stellar?** Not as designed. Steps 2–5 are the
product: the settlement asset (a fiat-backed stablecoin), the custody
objects (native Stellar accounts owned by the organizations, with the
network's own signer sets and thresholds — multi-sig where an organization
needs it), and the verifiability claim (any donor can open the hop on a
public explorer) are Stellar constructs. Remove Stellar and what remains is
the bank-transfer status quo this exists to replace — sub-cent fees and ~5s
finality are also what make a €5 gift economically viable, which EVM rails
could not reach at micro-donation scale.

## Security & key management

- **Organization-held keys.** Wallet keys are sharded (auth share + TEE
  enclave share) and reconstituted only inside a trusted execution
  environment during signing. A signature requires the live authenticated
  session of a signer; neither OpenCharities nor the wallet provider can
  sign unilaterally.
- **Created by the owner, never handed over.** Wallet creation takes the
  owner's live session as an argument — the wallet does not exist until its
  owner is present. There is no interface through which OpenCharities'
  server alone creates or controls a wallet (`src/privy/wallets.ts`).
- **Multi-sig on organization wallets.** On the OpenCharities Foundation's
  wallet — and on the wallets of foundations and organizations that onboard
  later — several named signers must approve before a payment leaves,
  enforced by the Stellar account's own signer set and threshold and checked
  in our code before an envelope is submitted. The two pilot initiative
  wallets start with a single approving owner: the same non-custodial
  position, one signer.
- **No secrets in this repository.** `.env.example` carries placeholders
  only; payment webhooks are verified (HMAC-SHA256, constant-time
  comparison) before any payload is trusted.

Detail, including the honest caveats:
[TECHNICAL.md](TECHNICAL.md#security--key-management) and
[ARCHITECTURE.md](ARCHITECTURE.md#custody-model--organizations-create-and-own-their-wallets).

## Tranches

Three tranches, one per SCF gate, each named for the gate it clears:

| # | Tranche | What it proves |
|---|---|---|
| 1 | **MVP** | The full flow demonstrated by hand: fiat donation (PSP) → on-ramp (ramp partner) → stablecoin in the Foundation's own non-custodial Stellar wallet → transfer to an initiative wallet → off-ramp back to fiat. The aim is to bring the donation-to-Foundation-wallet leg to mainnet as early as possible inside this tranche, so real donations start flowing. |
| 2 | **Testnet** | The manual flows proven in Tranche 1 become an automated, user-facing platform: donation traceability, organization onboarding, disbursement and off-ramp built into the product with a proper interface. |
| 3 | **Mainnet** | The platform goes live with real donors and real initiatives: two pilot initiatives receive donations, take disbursements, and convert to local fiat, with board- and auditor-facing reporting over on-chain funds. |

## Deliverables

Seven deliverables across three tranches, plus a kickoff line on award
acceptance; 18 weeks end to end, with the closing report in the final
tranche. Titles, amounts and measures match the SCF Build submission (Aug
2026). Estimated dates are window-relative, as filed: SCF asks for an
estimated completion inside each tranche's 90-day window, not a signed
calendar deadline. Per-deliverable detail:
[docs/deliverables/](docs/deliverables/).

| Deliverable | Tranche | Estimated completion | Hours | Amount | Measure |
|---|---|---|---|---|---|
| **Kickoff / setup** — environment and production setup, partner contracting and Foundation KYB, project scaffolding | — | on award acceptance | 40 | $4,800 | environments provisioned and partner onboarding started, recorded in this repository before D1 |
| **D1** — Fiat donation rail live on Stellar: checkout → the Foundation's own virtual account → stablecoin in its own non-custodial Stellar wallet | 1 — MVP | within the first half of this tranche's 90-day window | 52 | $5,900 | a donation arriving as stablecoin in the Foundation's Stellar wallet, with its transaction hash published; conversion record and recorded walkthrough published in this repository |
| **D2** — Full flow demonstration: donation to off-ramp — a second non-custodial wallet standing in for a pilot initiative receives an on-chain disbursement and off-ramps to local fiat | 1 — MVP | by the end of this tranche's 90-day window | 75 | $8,300 | recorded walkthrough of the full chain — donation, Foundation wallet arrival, on-chain disbursement to the initiative wallet, off-ramp to fiat — with all Stellar transaction hashes and ramp-partner transfer records published in this repository |
| **D3** — Donation traceability: each donation reconciled to its on-chain payment, with a donor-facing status view | 2 — Testnet | within the first half of this tranche's 90-day window | 41 | $4,200 | demo showing a donation's full chain with its Stellar transaction references, accessible at a shareable status URL |
| **D4** — Organization onboarding: KYB → the organization creates its own non-custodial wallet with its own keys and signers → live donation page | 2 — Testnet | around the midpoint of this tranche's 90-day window | 47 | $4,900 | recorded demo of an organization completing onboarding, creating its wallet, signing in and viewing its balance; wallet addresses and block-explorer links published in this repository |
| **D5** — Integrated disbursement and off-ramp flow: dashboard-triggered, signer-approved, one flow for every currency and region the ramp partner supports | 2 — Testnet | by the end of this tranche's 90-day window | 82 | $8,900 | an end-to-end disbursement and off-ramp executed and documented from an organization-owned wallet, including the on-chain leg with an explorer link and the signer approvals that authorized it |
| **D6** — Two pilot initiatives live, receiving and spending real donations | 3 — Mainnet | within the first two-thirds of this tranche's 90-day window | 110 | $11,900 | first real donation and disbursement for each initiative, with published transaction hashes and live public traceability pages; video walkthrough of the complete flow |
| **D7** — Accountability layer: board and auditor reporting — period statements, balances and disbursement history over on-chain funds | 3 — Mainnet | by the end of this tranche's 90-day window | 101 | $11,100 | exportable statement generated from live on-chain data for the OpenCharities Foundation; post-launch monitoring report delivered as a closing artifact |

**Budget.** $60,000 in XLM: $4,800 kickoff and setup on award acceptance ·
Tranche 1 $14,200 · Tranche 2 $18,000 · Tranche 3 $23,000. Tranche 3
carries the largest share because production go-live and the accountability
layer are the heaviest engineering in the plan — they are what turns a
demonstrated flow into two initiatives actually receiving and spending real
money, with reporting an auditor will accept.

**Effort.** 548 hours across seven roles over the 18 weeks — roughly 0.75 FTE
of engineering — at a blended $109/hour. Every amount above is role rate ×
role hours, not a lump sum:

| Role | Rate | Hours | Cost |
|---|---|---|---|
| Backend / Stellar engineer | $125/h | 144 | $18,000 |
| Platform engineer | $100/h | 153 | $15,300 |
| Agentic-development consultant | $150/h | 60 | $9,000 |
| QA engineer | $90/h | 68 | $6,120 |
| Product designer, UX | $80/h | 54 | $4,320 |
| Penetration tester | $125/h | 30 | $3,750 |
| Project lead | $90/h | 39 | $3,510 |
| **Total** | | **548** | **$60,000** |

By tranche: 40 h kickoff · Tranche 1 127 h · Tranche 2 170 h · Tranche 3
211 h. QA, security testing and design are 152 of the 548 — just under 30%
of the effort, 80% of it in Tranches 2 and 3. Tranche 1 already carries a
share of it because that tranche runs a live off-ramp converting real money,
which is not something to defer.

Tranche gates: Tranche 1 is the SCF MVP gate — the whole donor-to-off-ramp
flow demonstrated end to end, with the donation-to-Foundation-wallet leg
brought to Stellar mainnet as early inside the tranche as we can manage, so
real donations start flowing. Tranche 2 is the testnet gate, where those
hand-run flows become an automated, user-facing product proven on the test
network. Tranche 3 is the mainnet gate, where the platform runs in
production with real donors and the two pilot initiatives; the target is to
complete it by the end of 2026. "MVP / testnet / mainnet" are SCF's tranche
labels, not a description of which network we run on — the donation leg aims
at Stellar mainnet from Tranche 1.

One boundary worth stating explicitly, because the deliverable titles can
read the other way: the Foundation's own non-custodial wallet exists from D1
and receives donations from Tranche 1. **D4 productises the onboarding and
custody layer** around it — KYB, the email-code sign-in UI in OpenCharities'
white-label interface, and initiative organizers creating their own wallets
with their own keys and signers — rather than creating the Foundation's
wallet for the first time.

Opening the platform to more **foundations** is not part of this Build. It
is the subject of a following grant round; Tranche 3 takes the two pilot
**initiatives** inside the OpenCharities Foundation into production.

## Evidence

[docs/evidence/](docs/evidence/) is pre-created and currently empty — no
deliverable has completed. As each tranche delivers, it gains a
`MILESTONE-N.md` report mapping every deliverable in that tranche to its
status and evidence: transaction hashes, explorer links, demo recordings, CI
run links. Each deliverable's file under
[docs/deliverables/](docs/deliverables/) links the same artifacts, so
completion is checkable from this repository alone. The pattern is
documented in [docs/evidence/README.md](docs/evidence/README.md).

## Partners

Stated plainly so reviewers can hold us to it:

- **Wallets — embedded non-custodial Stellar wallets** (e.g. Privy, on the
  SCF Integration List): organizations create and own them; OpenCharities
  holds no key.
- **Payment service provider** (e.g. Stripe): ordinary fiat checkout,
  one-off and recurring.
- **Regulated on/off-ramp partner** (e.g. Bridge): the on-ramp mechanism —
  fiat settled into the organization's own virtual account, converted and
  delivered to its own external Stellar address — is confirmed with the
  partner in writing (Aug 2026). The off-ramp is the documented route in the
  other direction, global and licensed through the partner, and is not
  confirmed in writing yet.
- **Physical cash corridor** (e.g. MoneyGram): the optional complement to
  the ramp partner in Tranche 3, in regions where the partner has no
  off-ramp and an organizer needs cash. Contingent on the region — the
  Namibia pilot initiative is the live case — and carrying no budget line
  and no deliverable of its own.
- **Not yet signed.** Commercial terms are not signed with any partner, and
  Foundation KYB is not completed with any partner — which is why partner
  contracting and KYB sit in the kickoff work before D1 rather than being
  assumed done.

Nothing on-chain depends on a provider: the wallets and every transfer
between them are native Stellar constructs under our own code.

## Beyond this Build

Not scope here, and carrying no budget line:

- **Opening the platform to more foundations.** This Build serves the
  OpenCharities Foundation and the initiatives inside it. Onboarding other
  foundations is the subject of a following grant round.
- **Licensed custody** as an option for larger NGOs that require a regulated
  custodian, once a regulated provider supports Stellar custody.
- **Mass payouts.** The Stellar Disbursement Platform is a mass-payout tool.
  There is no mass-payout use case in this grant, so it is a future item —
  not a corridor tool and not part of any deliverable here.

## License + open-source statement

[Apache-2.0](LICENSE), copyright OpenCharities Foundation, from day one —
not "a plan to open-source later." All donation-rail code built under the
SCF Build award lands in this public repository, evidence artifacts
included, so completion of each deliverable is checkable from this
repository alone.
