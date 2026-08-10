# Deliverables — tranche map + evidence process

One file per deliverable (`D1.md` … `D8.md`). Titles, scope sentences,
completion measures, dates and amounts match the SCF Build submission
(Aug 2026).

## Tranche map

4-month timeline. Kickoff (T0): 1 Sept 2026, upon award approval. Week
offsets from T0 are the commitment; calendar dates assume the 1 Sept kickoff.

Tranches are named for what they prove. The SCF gate each one maps to is in
parentheses — "MVP / testnet / mainnet" are SCF's tranche labels, not a
description of which network we run on: the donation leg is on Stellar
mainnet from tranche 1.

| Tranche | Deliverables | Amount | What it proves |
|---|---|---|---|
| 1 — **Donations arrive on Stellar** (MVP gate) | D1, D2 | $15,200 | Fiat donation → stablecoin → the Foundation's own non-custodial Stellar wallet, live on Stellar mainnet: real donations, each reconciled to its on-chain payment, transaction hashes published, shareable donor status URL. Complete by week 6 (13 Oct 2026). |
| 2 — **Initiatives get their own wallets, and can spend** (testnet gate) | D3, D4, D5 | $22,800 | Initiatives create their own self-custodial wallets through the platform; the two pilot initiatives go live, receive disbursements from the Foundation, and spend — including the global off-ramp into local fiat. The initiative leg is validated on the test network, then cut over to live. Complete by week 12 (24 Nov 2026). |
| 3 — **The pilot expands** (mainnet gate) | D6, D7, D8 | $30,400 | Repeatability and accountability: more initiatives join alongside the two pilots through self-serve onboarding with no engineers in the loop, are funded end to end, and board- and auditor-facing reporting over on-chain funds. Week 16 (22 Dec 2026); 14-day monitoring report by week 18. |

| Deliverable | Week · date | Amount |
|---|---|---|
| Kickoff / setup — environments, partner contracting, Foundation KYB, scaffolding | on award acceptance | $7,600 |
| [D1](D1.md) — Fiat donation rail, live on mainnet | week 3 · 22 Sept 2026 | $7,800 |
| [D2](D2.md) — Stellar transaction layer + traceability ledger | week 6 · 13 Oct 2026 | $7,400 |
| [D3](D3.md) — Organizations create their own wallets | week 9 · 3 Nov 2026 | $9,800 |
| [D4](D4.md) — Two pilot initiatives live with real donations | week 11 · 17 Nov 2026 | $7,600 |
| [D5](D5.md) — Global off-ramp from the organizer's own wallet | week 12 · 24 Nov 2026 | $5,400 |
| [D6](D6.md) — Self-serve initiative onboarding | week 14 · 8 Dec 2026 | $11,400 |
| [D7](D7.md) — Pilot expansion: additional initiatives onboarded and funded | week 15 · 15 Dec 2026 | $9,200 |
| [D8](D8.md) — Accountability layer + monitoring | week 16 · 22 Dec 2026 (monitoring to week 18) | $9,800 |

Total: **$76,000 in XLM**.

Real money starts in tranche 1 — donations land on Stellar mainnet in the
Foundation's own wallet from D1. Tranche 2 takes it the rest of the way: the
initiative leg is validated on the test network and cut over to live inside
that tranche, so the pilot initiatives are receiving and spending real funds
while there is still runway to harden the platform. Tranche 3 is genuinely
new work: what tranche 2 hand-runs for two initiatives becomes a self-serve
path further initiatives can follow without us in the loop.

Because donations land in tranche 1, the Foundation's own non-custodial
wallet exists from D1 and is live on Stellar mainnet by week 6. D3 does not
create it: **D3 hardens and productises the custody layer** — the signing
configuration, the email-code sign-in UI in OpenCharities' white-label
interface, and wallet provisioning for initiative organizers.

**Before D1** (on award acceptance): environment and production setup,
partner contracting, Foundation KYB, and project scaffolding. Real work with
real lead time, and a prerequisite for D1 rather than part of it.

Scope: **stablecoin and fiat, global by design.** Nothing in the architecture
is currency- or country-specific, and the first two initiatives are in the
Netherlands and in Namibia. Where the ramp partner has no off-ramp in an
initiative's region, a physical cash-out through MoneyGram is the corridor
complement, in scope in D7 with no separate budget line. Opening the platform
to more foundations belongs to a following grant round, not this Build. Mass
payouts (the Stellar Disbursement Platform) are a future item with no use
case in this grant; licensed custody for larger NGOs is a later milestone.

## Evidence process

`docs/evidence/` is pre-created and currently empty — no deliverable has
completed. Verification per tranche is a file append, not a restructure:

1. When a tranche's deliverables complete, a `MILESTONE-<n>.md` delivery
   report lands in `docs/evidence/`, mapping each deliverable to its original
   completion measure, its status, and its artifacts (demo recording links,
   explorer links, transaction hashes, CI run links from D4 onward). Pattern:
   [../evidence/README.md](../evidence/README.md).
2. The deliverable's `D<n>.md` **Evidence** section is updated to link those
   artifacts, and Stellar transaction hashes are written in-line.
3. The deliverables table in the repository README stays in sync with the
   same artifacts.

Each deliverable's **Measure** line is the completion measure the SCF panel
grades against, worded as in the submission; evidence is only ever appended,
never reworded after the fact.
