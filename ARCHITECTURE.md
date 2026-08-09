# Architecture

This file mirrors the architecture of the OpenCharities SCF Build submission
as filed (9 Aug 2026). It keeps the discipline of the internal decision
record: **decided** and **open** are never mixed, and nothing is asserted as
built that is not built. Today nothing in this repository runs — see
[README.md](README.md) for the honest build status.

The visual version of this outline is published at
[opencharities.com/stellar-architecture](https://opencharities.com/stellar-architecture).
This file is self-contained; the link is a convenience, not a dependency.

## Principles

- **Invisible blockchain.** The donor pays fiat; conversion to a stablecoin
  happens silently; the recipient sees money arriving in its own currency.
  No donor or organization touches a seed phrase, gas, or the word "crypto."
  The flow is invisible; the ecosystem choice is not — the platform openly
  builds on and credits Stellar.
- **Self-custody is the moat.** Every organization creates and owns its own
  Stellar wallet. OpenCharities never holds keys and cannot move, block, or
  approve an organization's funds. That is the strongest available
  non-custody position, and it is what makes every transfer a real
  transaction between accounts with real owners.
- **Genuine on-chain footprint.** Every wallet is a native Stellar account;
  every transfer is a native Stellar payment constructed and submitted by our
  own code. Traceability on a public explorer holds by construction.
- **No own stablecoin, ever.** Donations settle in an existing fiat-backed
  stablecoin on Stellar; the blockchain layer stays backend-only.
- **Stablecoin and fiat, global by design.** Nothing in the architecture is
  currency- or country-specific: the settlement asset, the payout currency
  and the fiat edges are configuration, not assumptions baked into the
  design. The first two initiatives are in the Netherlands and in Namibia.

## System overview

Two stacks exist; only one is the target of this repository.

**Built stack (sandbox-proven, not the target).** A PSP collecting one-off
and recurring donations, settling into a euro stablecoin held in a
multi-signature treasury on another chain. Sandbox-shipped and e2e-tested in
the platform repository. It proves the product; its economics and reach are
why it is being replaced, and none of it carries over — this repository is a
rebuild, not a migration.

**Stellar target stack (this repository).**

```
Donor (opencharities.com)
  │  ordinary fiat checkout — one-off and recurring
  ▼
Payment service provider (e.g. Stripe)                          (src/stripe/)
  │  settles the donation into the Foundation's own virtual
  │  account at the regulated on/off-ramp partner
  ▼
The Foundation's own virtual account (e.g. Bridge)              (src/bridge/)
  │  converts incoming fiat into a stablecoin on Stellar and delivers
  │  it to an external Stellar address; the partner holds no Stellar
  │  balance of its own
  ▼
The Foundation's own non-custodial Stellar wallet               (src/privy/)
  │  native Stellar payment, built, signed and submitted by
  │  OpenCharities' own Stellar layer                          (src/stellar/)
  ▼
Initiative organizer's own non-custodial Stellar wallet
  │  multi-sig: several named signers approve before money leaves
  ▼
Off-ramp: stablecoin out of the organizer's own wallet, through the
regulated and licensed ramp partner, into local fiat — global
```

Decided: Stellar as the chain; embedded **self-custodial wallets that
organizations create and own themselves** as the custody layer; an ordinary
fiat checkout through a payment service provider; a regulated on/off-ramp
partner on both fiat edges. Rationale for Stellar: sub-cent fees and ~5
second finality make a €5 gift and a €50k transfer cost effectively the same;
settlement in an established fiat-backed stablecoin; public verifiability;
native multi-signature accounts with real owners, which is what lets custody
sit with the organizations rather than with us.

### Why an organization-owned wallet is the on-ramp destination

The Foundation holds its own virtual account at the ramp partner. Donor money
settles from the PSP into that account, converts to a stablecoin
automatically, and is delivered to an external Stellar address. The partner
does not hold Stellar balances — it converts and pays out to an address it
does not control. That constraint is the reason the architecture looks the
way it does: the only sensible destination is a Stellar account the
Foundation itself owns. There is no intermediate provider-held balance
between the donor's payment and the Foundation's own wallet.

This on-ramp mechanism is confirmed with the ramp partner in writing (Aug
2026).

## Custody model — organizations create and own their wallets

The custody layer is embedded self-custodial Stellar wallets, **created by
the organizations themselves through the OpenCharities platform**.
OpenCharities does not pre-create wallets and does not hand control over
afterwards; there is no moment at which a funded or fundable wallet answers
to our servers.

1. **KYB onboarding.** The organization (for a Dutch stichting: KvK, UBO,
   board) is verified before anything is provisioned.
2. **The organization creates its own wallet.** A user of the organization
   signs in with an email one-time code inside OpenCharities' fully
   white-label UI and the wallet is created under that account — own keys
   from the first moment. No seed phrase is ever shown; no crypto vocabulary
   appears.
3. **Trustline, executed by the owner.** The account is funded with a small
   XLM balance for reserves and fees, and a `changeTrust` operation — built
   by us, signed by the owner — establishes the trustline to the stablecoin
   issuer. Until that trustline exists the account cannot receive the asset
   at all, so this strictly precedes pointing any ramp payout at the address.
4. **Multi-sig signer set.** On organization wallets, several named signers
   (board members, a treasurer, a second director) are added to the account
   with weights and a threshold, so a payment cannot leave on one person's
   say-so. The signer-set change is itself a Stellar `setOptions` operation
   the owner signs.
5. **Spending.** OpenCharities builds the transaction and presents it for
   approval; each named signer approves in the white-label UI; the envelope
   is submitted only once the collected signatures meet the account's
   threshold. OpenCharities holds no signer key and cannot produce a
   signature at any point.

The wallet provider's role is deliberately narrow: key management (sharded,
reconstituted only inside a TEE) and raw Ed25519 signing over a transaction
hash we supply. It supports Stellar at "Tier 2" — address derivation and
raw-sign — which is precisely why the entire Stellar transaction layer below
is OpenCharities' own engineering, funded by this award.

## Donation flow: sequence

1. A donor completes an ordinary fiat checkout (one-off or recurring) on
   opencharities.com. The checkout session carries our `donation_id` in its
   metadata.
2. The PSP delivers the completion webhook. The handler
   (`src/stripe/webhook.ts`) verifies the HMAC-SHA256 signature and produces
   a typed `DonationEvent`; the donation record is created.
3. Settlement flows into the Foundation's own virtual account at the ramp
   partner (`src/bridge/client.ts`), where it converts to a stablecoin and is
   delivered to the Foundation's own Stellar address.
4. The funds arrive in the Foundation's own non-custodial Stellar wallet. Our
   payment reader (`src/stellar/payments.ts`) observes the payment on the
   public ledger and confirms it independently of any provider's API.
5. The traceability ledger reconciles the donation to that on-chain payment
   by matching the ramp partner's transfer record — amount, currency, timing,
   transfer id, and the destination transaction hash the partner reports —
   against the observed Stellar payment. **No memo or on-chain reference is
   used**; the reconciliation is ours, in our ledger, auditable against the
   partner's records. The donor gets a shareable status URL showing the full
   chain with its real Stellar transaction references (D2).

## Disbursement and off-ramp: sequence

1. OpenCharities constructs a native Stellar payment from the Foundation's
   wallet to the initiative organizer's own wallet — amount and stablecoin
   asset, no memo, nothing but a plain payment between two owned accounts.
2. The transaction is presented for approval in the white-label UI. Each
   named signer of the sending wallet approves; each approval produces a
   signature over the 32-byte transaction hash. OpenCharities cannot produce
   any of those signatures itself.
3. Once the collected signature weight meets the account's threshold, we
   submit the envelope. The transfer is a genuine public-ledger payment
   between two organization-owned accounts — openable on a public explorer by
   construction.
4. Our payment reader confirms the transfer; the traceability ledger and the
   public per-initiative page are updated with the transaction hash and
   explorer link.
5. **Off-ramp.** When an organizer wants local fiat, the stablecoin leaves
   its own multi-sig wallet — its own signers approving — and the regulated,
   licensed ramp partner converts it into local fiat. This is global: it is
   not tied to one currency, one region, or one banking arrangement. Unlike
   the on-ramp, this route is documented but not confirmed in writing with
   the partner yet.

## Stellar-native engineering we build ourselves

The wallet provider signs hashes; it does not construct, submit, or trace
anything. What this award funds is the Stellar-side product, all of it
landing in this repository:

- **Transaction construction + submission** — payments built with
  `@stellar/stellar-sdk`, hashes prepared for raw signing, signed envelopes
  submitted to the network.
- **Trustline and signer-set operations** — `changeTrust` at wallet setup and
  `setOptions` for the multi-sig signer set, both executed by the wallet
  owner.
- **Signature collection** — one approval per named signer, with the weight
  arithmetic that decides when an envelope may be submitted
  (`src/privy/wallets.ts`).
- **Reading settled payments back** — our own read of the public ledger,
  independent of any provider's API. The stub covers record mapping and asset
  filtering; D2 adds durable cursor persistence across restarts, so a restart
  resumes from the last processed paging token rather than replaying or
  skipping payments (`src/stellar/payments.ts`).
- **The traceability ledger** — donation ↔ on-chain reconciliation from ramp
  transfer records and observed Stellar payments; built once, in D2, and read
  by everything downstream.
- **Balance reads** — organizations see "€12,500 available", never an
  address; the number is read from the public ledger, not from a partner
  ledger.
- **Explorer deep links** — every confirmed hop rendered as a public,
  clickable link on the traceability pages.

This layer is provider-independent by design: whichever vendor serves the
fiat edges or the key management, the wallets, payments, and trace pipeline
are native Stellar. The mechanics each piece has to respect:

### Stellar account mechanics

- **Trustlines.** An account cannot hold or receive a non-native asset before
  a trustline to that asset's issuer exists. We build the operation, the
  owner signs it, and "trustline present" is a precondition the fund-routing
  path checks rather than assumes.
- **Reserves.** Every Stellar account carries a base reserve, and each
  trustline and each extra signer adds one. The Foundation funds these
  reserves; sponsored reserves are the plan for organizer wallets, so
  organizers never need to hold XLM.
- **Multi-signature.** Stellar accounts carry a signer set with per-signer
  weights and low/medium/high thresholds. A payment is a medium-threshold
  operation, so "several named signers must approve" is enforced by the
  network itself, not only by our UI. Our code refuses to submit an envelope
  whose collected weight is below the threshold, and refuses to configure a
  policy any single signer could satisfy alone.
- **Sequence numbers.** Each account has a single monotonically advancing
  sequence number, so envelopes from one wallet are built and submitted
  through a single writer per account: load the current sequence, build,
  collect signatures, submit, and only then release the next build. A
  `tx_bad_seq` result reloads the account and rebuilds rather than
  resubmitting the stale envelope — and the rebuilt transaction is
  re-approved, never carried over blindly.
- **Fees and retries.** Transactions pay a fee in XLM, bid against the
  ledger's surge pricing. Envelopes are built with a fee above the current
  base fee and with time bounds, so an envelope that does not land expires
  instead of lingering. Retry is classified, never blind:
  `tx_insufficient_fee` rebuilds at a higher fee, `tx_too_late` rebuilds with
  fresh time bounds, and after a submission timeout we look the transaction
  hash up to establish whether it already succeeded before constructing
  anything new.
- **No memos.** Payments carry no OpenCharities reference. Reconciliation is
  done in our ledger against the ramp partner's transfer records, which keeps
  the on-chain objects plain and keeps the correlation in a place an auditor
  can check against both sides.
- **Network selection.** Testnet and mainnet differ by API endpoint, network
  passphrase and stablecoin issuer account. The passphrase is mixed into the
  transaction hash that gets signed, so a mismatch fails as an invalid
  signature rather than as a wrong-network payment. All three are
  configuration, which is what makes the cutover inside Tranche 2 an
  operational step rather than a rewrite.
- **Stablecoin issuer accounts.** These are the issuer's own published
  Stellar addresses for the asset we settle in — a fact about the asset, not
  an integration with any issuer product or minting service. The settled
  asset is matched on code **and** issuer, so a look-alike asset from an
  unknown issuer is never counted:

  | Role | Network | Issuer account |
  |---|---|---|
  | Euro-denominated stablecoin | Testnet | `GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO` |
  | Euro-denominated stablecoin | Mainnet | `GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2` |
  | USD-denominated stablecoin | Testnet | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
  | USD-denominated stablecoin | Mainnet | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` |

  The pilot settles in the euro-denominated asset; the reader also tracks the
  USD asset, so paying out in USD needs no pipeline change.

## Partner status

**Decided**

- **Custody:** embedded self-custodial Stellar wallets (e.g. Privy, on the
  SCF Integration List), created and owned by each organization. Wallet
  creation under the owner's own session, email one-time-code sign-in, and
  raw-sign on Stellar are documented, generally available functionality.
- **Fiat collection:** an ordinary checkout through a payment service
  provider (e.g. Stripe), one-off and recurring.
- **Fiat edges:** a regulated on/off-ramp partner (e.g. Bridge). The on-ramp
  — the organization's own virtual account receives settled fiat, converts it
  to a stablecoin and delivers it to its own external Stellar address — is
  confirmed with the partner in writing (Aug 2026). The partner does not
  custody Stellar wallets, which is what makes an organization-owned address
  the delivery destination.

**Open items**

- **The off-ramp is not confirmed in writing.** Stablecoin out of an
  organizer's own wallet into local fiat through the licensed partner is the
  documented route; written confirmation is outstanding, and D5 is where it
  is proven end to end.
- **Commercial terms** are not signed with any partner, and Foundation KYB
  is not completed with any partner. Both sit in the kickoff work — partner
  contracting and Foundation KYB — before Deliverable 1, rather than being
  assumed done.

**What none of this affects:** the wallets, the Foundation → organizer
payments, the multi-sig approvals, and the explorer traceability are all
native Stellar constructs under our own code.

## Regulatory posture

Custody sits with the organizations themselves — wallets they create and own,
in which OpenCharities holds no signer key and cannot initiate, approve, or
block a transaction. This is a designed regulatory position:

- **OpenCharities** provides software, not custody. Under MiCA
  Art. 3(1)(17), custody turns on *controlling* crypto-assets or the means of
  access on behalf of clients; with no key and no unilateral capability,
  OpenCharities has the strongest available non-custody argument. The "shared
  control ≠ control" reading for sharded-key setups is the consensus lean,
  not settled law — Dutch counsel sign-off is a stated open item, not
  assumed.
- **The Foundation's own funds** in its own wallet are outside MiCA scope
  entirely: holding your own assets is not a crypto-asset service to clients.
  Donations are legally gifts to the Foundation with an allocation wish;
  ownership transfers to an organizer only at the on-chain payment to the
  organizer's own wallet.
- **Scope honesty:** self-custody fits our Foundation and the smaller
  organizations we target first. Larger NGOs that require a licensed
  custodian are a future milestone for when a regulated provider supports
  Stellar custody — stated as roadmap, not offered today.

The receiving entity is the OpenCharities Foundation. It has **applied for**
ANBI status (the Dutch public-benefit-institution designation) and does not
hold it: an earlier application was rejected in June 2026, the foundation's
structure was revised in response, and a new application was filed in July
2026. No decision has been issued. ANBI status is not claimed anywhere in
this submission, no tax-deductibility is offered on its basis, and nothing in
this Build depends on the outcome.

## Explicitly out of scope

- **Mass payouts.** The Stellar Disbursement Platform is a mass-payout tool.
  There is no mass-payout use case in this grant, so SDP is a future item —
  it is not part of any deliverable here.
- **Physical cash corridors.** MoneyGram is the optional complement to the
  ramp partner where the partner has no off-ramp and an organizer needs
  physical cash-out. Optional exploration inside Tranche 3, with no budget
  line attached.
- **Conditional or milestone-gated release of funds.** That is escrow-style
  logic; nothing here designs or funds it.
