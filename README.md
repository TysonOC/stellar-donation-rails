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
| [docs/deliverables/](docs/deliverables/) | One file per deliverable D1–D8: scope, measure, date, amount |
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
  │  delivers it to an external Stellar address — the partner holds
  │  no Stellar balance of its own
  ▼
The Foundation's own non-custodial Stellar wallet               (src/privy/)
  │  multi-sig: several named board signers approve before money
  │  leaves. Native Stellar payment, built and submitted by
  │  OpenCharities' own Stellar layer                          (src/stellar/)
  ▼
Initiative organizer's own non-custodial Stellar wallet
  │  self-custodial too; the two pilot initiative wallets have a
  │  single approving signer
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
The **two pilot initiative wallets are single-signer**: self-custodial in
exactly the same way, with one approving signer, which is what a small
initiative can actually operate. An initiative that later onboards as an
organization moves to the multi-sig model.

**The ramp partner never holds the money on-chain.** The Foundation holds
its own virtual account at the regulated partner. Fiat settled into that
account converts to a stablecoin and is paid out to an external Stellar
address — the partner does not custody Stellar balances, which is precisely
why the delivery destination is a wallet the Foundation itself owns. This
on-ramp mechanism is confirmed with the partner in writing (Aug 2026). The
off-ramp is the documented route in the other direction: from the
organizer's own wallet, through the licensed partner, into local fiat,
anywhere the partner settles.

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
  on-chain payment in the platform ledger (D2), by matching the ramp
  partner's transfer records against the resulting Stellar payment. The
  correlation lives where it can be audited — our records next to the
  partner's — and the on-chain objects stay plain native payments carrying
  no reference of ours.
- **Network selection is configuration.** Testnet and mainnet differ by API
  endpoint, network passphrase (mixed into every transaction hash, so a
  mismatch produces a signature the network rejects) and stablecoin issuer
  account. All three are configuration. The Foundation leg runs on mainnet
  from Tranche 1; the initiative leg is validated on the test network in
  Tranche 2 and cut over to live inside that tranche — an operational step,
  not a rewrite.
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
  wallets are single-signer: the same self-custody, one approving signer.
- **No secrets in this repository.** `.env.example` carries placeholders
  only; payment webhooks are verified (HMAC-SHA256, constant-time
  comparison) before any payload is trusted.

Detail, including the honest caveats:
[TECHNICAL.md](TECHNICAL.md#security--key-management) and
[ARCHITECTURE.md](ARCHITECTURE.md#custody-model--organizations-create-and-own-their-wallets).

## Tranches

Three tranches, each named for what it proves and mapped to one SCF gate:

| # | Tranche | What it proves |
|---|---|---|
| 1 | **Donations arrive on Stellar** (MVP gate) | The complete flow — fiat donation → stablecoin → the Foundation's own non-custodial Stellar wallet — live on Stellar mainnet. Real donations, each reconciled to its on-chain payment, transaction hashes published, and a shareable donor status URL. |
| 2 | **Initiatives get their own wallets, and can spend** (testnet gate) | Initiatives create their own self-custodial wallets through the platform, the two pilot initiatives go live and receive disbursements from the Foundation, and money leaves an organizer's own wallet into local fiat through the global off-ramp. The initiative leg is validated on the test network, then cut over to live. |
| 3 | **The pilot expands** (mainnet gate) | More initiatives join alongside the two pilots: self-serve initiative onboarding with no engineers in the loop, those initiatives funded end to end, and board- and auditor-facing reporting over on-chain funds. |

## Deliverables

Eight deliverables across three tranches; 4-month timeline, kickoff (T0)
1 Sept 2026 upon award approval. Titles, weeks, amounts and measures match
the SCF Build submission (Aug 2026). Per-deliverable detail:
[docs/deliverables/](docs/deliverables/).

| Deliverable | Tranche | Week · date | Amount | Measure |
|---|---|---|---|---|
| **Kickoff / setup** — environment and production setup, partner contracting and Foundation KYB, project scaffolding | — | on award acceptance | $7,600 | environments provisioned and partner onboarding started, recorded in this repository before D1 |
| **D1** — Fiat donation rail: checkout → stablecoin in the Foundation's own non-custodial Stellar wallet | 1 — Donations arrive on Stellar | week 3 · 22 Sept 2026 | $7,800 | recorded demo of a live donation arriving as a stablecoin in the Foundation's own wallet on Stellar mainnet; conversion record and the resulting Stellar transaction hash published in this repository's README |
| **D2** — Stellar transaction layer + donation traceability ledger | 1 — Donations arrive on Stellar | week 6 · 13 Oct 2026 | $7,400 | demo showing a donation's full chain with its Stellar transaction references at a shareable status URL |
| **D3** — Organizations create their own non-custodial Stellar wallets | 2 — Initiatives get their own wallets | week 9 · 3 Nov 2026 | $9,800 | recorded demo of an initiative's user creating its wallet, signing in with an email code, seeing its on-chain balance; wallet addresses and block-explorer links published in this repository |
| **D4** — The two pilot initiatives live, receiving real donations | 2 — Initiatives get their own wallets | week 11 · 17 Nov 2026 | $7,600 | video walkthrough with published test-network transaction links, then the first real donation and disbursement for each pilot initiative, each with a published transaction hash and a live public page |
| **D5** — Global off-ramp: stablecoin out of the organizer's own wallet into local fiat | 2 — Initiatives get their own wallets | week 12 · 24 Nov 2026 | $5,400 | an off-ramp executed and documented end to end from an organizer-owned wallet, including the on-chain leg with an explorer link and the recorded approvals that authorized it: the organizer's own signer approval on the pilot initiative's single-signer wallet, and the multi-sig board approvals on the Foundation's disbursement that funded it |
| **D6** — Self-serve initiative onboarding: KYB → the initiative creates its own wallet → live donation page, no engineering involvement | 3 — The pilot expands | week 14 · 8 Dec 2026 | $11,400 | a new initiative completes onboarding inside the Foundation without our engineers touching the system; its wallet address and first transaction hash published |
| **D7** — Pilot expansion: additional initiatives onboarded and funded end to end | 3 — The pilot expands | week 15 · 15 Dec 2026 | $9,200 | transaction hashes for the donation and the disbursement of an initiative onboarded through D6; live public traceability page; where the ramp partner has no off-ramp in that initiative's region, a documented physical cash-out through MoneyGram; a short written record of which initiatives asked for self-custody and why |
| **D8** — Accountability layer: board- and auditor-facing reporting | 3 — The pilot expands | week 16 · 22 Dec 2026, monitoring to week 18 | $9,800 | exportable statement generated from live on-chain data for the OpenCharities Foundation; 14-day post-launch monitoring report by week 18 (early Jan 2027) |

**Budget.** $76,000 in XLM: $7,600 kickoff and setup on award acceptance ·
Tranche 1 $15,200 · Tranche 2 $22,800 · Tranche 3 $30,400. Tranche 3
carries the largest share because self-serve onboarding and the
accountability layer are the heaviest engineering in the plan — they are
what turns two hand-run pilots into a path further initiatives can follow
without us in the loop.

Tranche gates: Tranche 1 is the SCF MVP gate — real donations landing on
Stellar mainnet in the Foundation's own wallet by week 6 (13 Oct 2026);
Tranche 2 is the testnet gate, complete by week 12 (24 Nov 2026), where the
initiative leg is validated on the test network and then cut over to live
inside the tranche; Tranche 3 is the mainnet gate at week 16 (22 Dec 2026),
with the monitoring report in week 18. "MVP / testnet / mainnet" are SCF's
tranche labels, not a description of which network we run on: the donation
leg is on Stellar mainnet from Tranche 1. Week offsets from T0 are the
commitment; calendar dates assume the 1 Sept kickoff.

One boundary worth stating explicitly, because the deliverable titles can
read the other way: the Foundation's own non-custodial wallet exists from D1
and is receiving live donations on Stellar mainnet from Tranche 1 (week 6).
**D3 hardens and productises the custody layer** around it — the signing
configuration, the email-code sign-in UI in OpenCharities' white-label
interface, and wallet provisioning for initiative organizers — rather than
creating the Foundation's wallet for the first time.

Opening the platform to more **foundations** is not part of this Build. It
is the subject of a following grant round; Tranche 3 expands the pilot with
more **initiatives** inside the OpenCharities Foundation.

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

- **Wallets — embedded self-custodial Stellar wallets** (e.g. Privy, on the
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
- **Physical cash corridor** (e.g. MoneyGram): the complement to the ramp
  partner in regions where the partner has no off-ramp and an organizer
  needs cash. In scope in D7 and contingent on the region — the Namibia
  pilot initiative is the live case.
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
