# Deliverables — tranche map + evidence process

One file per deliverable (`D1.md` … `D7.md`). Titles, scope sentences,
completion measures, dates and amounts match the SCF Build submission
(Aug 2026).

## Tranche map

Seven deliverables across three tranches, plus a kickoff line on award
acceptance. 18 weeks end to end, with the closing report in the final tranche.
Dates are window-relative — SCF asks for an estimated completion, and each
tranche runs a 90-day window from its own start, so nothing here is pinned to
a calendar date.

Tranches are named for the SCF gate each one maps to. "MVP / testnet /
mainnet" are SCF's labels, not a description of which network we run on: the
aim in tranche 1 is to have the donation leg on Stellar mainnet as early as
possible.

| Tranche | Deliverables | Amount | Effort | What it proves |
|---|---|---|---|---|
| 1 — **MVP** | D1, D2 | $14,200 | 127 h | The full flow demonstrated end to end: fiat donation (Stripe) → on-ramp (Bridge) → stablecoin in the Foundation's own non-custodial Privy wallet on Stellar → on-chain transfer to an initiative wallet → off-ramp back to fiat (Bridge). Hand-run, recorded, every hash published. The aim is to bring the donation-to-Foundation-wallet leg to mainnet as early as possible within this tranche, so real donations start flowing. |
| 2 — **Testnet** | D3, D4, D5 | $18,000 | 170 h | The manual flows proven in tranche 1 become an automated, user-facing platform: donation traceability, organization onboarding, and dashboard-triggered disbursement and off-ramp with signer approvals, all built into the product with a proper interface. |
| 3 — **Mainnet** | D6, D7 | $23,000 | 211 h | The platform live with real donors and real initiatives: two pilot initiatives receive donations, take disbursements, and convert to local fiat — plus the board- and auditor-facing reporting over on-chain funds. Target: complete by end of 2026. |

| Deliverable | Estimated | Amount | Effort |
|---|---|---|---|
| Kickoff / setup — environments, partner contracting, Foundation KYB, scaffolding | on award acceptance | $4,800 | 40 h |
| [D1](D1.md) — Fiat donation rail live on Stellar | first half of tranche 1's 90-day window | $5,900 | 52 h |
| [D2](D2.md) — Full flow demonstration: donation to off-ramp | end of tranche 1's 90-day window | $8,300 | 75 h |
| [D3](D3.md) — Donation traceability | first half of tranche 2's 90-day window | $4,200 | 41 h |
| [D4](D4.md) — Organization onboarding | midpoint of tranche 2's 90-day window | $4,900 | 47 h |
| [D5](D5.md) — Integrated disbursement and off-ramp flow | end of tranche 2's 90-day window | $8,900 | 82 h |
| [D6](D6.md) — Two pilot initiatives live, receiving and spending real donations | first two-thirds of tranche 3's 90-day window | $11,900 | 110 h |
| [D7](D7.md) — Accountability layer: board and auditor reporting | end of tranche 3's 90-day window | $11,100 | 101 h |

Total: **$60,000 in XLM**, **548 hours**, seven people, blended rate $109/h —
roughly 0.75 FTE of engineering across 18 weeks. QA, security testing and
design account for 152 h, just under 30% of the effort, with 80% of that in
tranches 2 and 3.

Each deliverable file carries its own role-by-role effort split, so the cost
line can be read as hours and people rather than a lump sum.

Tranche 1 proves the whole chain by hand — donation to off-ramp — rather than
building half a platform. Tranche 2 turns those hand-run legs into product:
the same mechanics, now with an interface, traceability, and onboarding an
organization walks through on its own. Tranche 3 runs it in production with
two real pilot initiatives and closes with the reporting a board and an
auditor need.

Tranche 1 also runs a live off-ramp converting real money, which is why QA and
security testing are budgeted there rather than deferred to the end.

**Before D1** (on award acceptance): environment and production setup,
partner contracting, Foundation KYB, and project scaffolding. Real work with
real lead time, and a prerequisite for D1 rather than part of it.

Scope: **stablecoin and fiat, global by design.** Nothing in the architecture
is currency- or country-specific; off-ramp coverage follows Bridge's licensed
footprint, confirmed per country as each initiative onboards, and the first
two initiatives are in the Netherlands and in Namibia. Where Bridge has no
payout coverage in an initiative's country, a physical cash-out through
MoneyGram is the corridor complement, in scope in D6 with no separate budget
line. Opening the platform to more foundations belongs to a following grant
round, not this Build. Mass payouts (the Stellar Disbursement Platform) are a
future item with no use case in this grant; licensed custody for larger NGOs
is a later milestone.

## Evidence process

`docs/evidence/` is pre-created and currently empty — no deliverable has
completed. Verification per tranche is a file append, not a restructure:

1. When a tranche's deliverables complete, a `MILESTONE-<n>.md` delivery
   report lands in `docs/evidence/`, mapping each deliverable to its original
   completion measure, its status, and its artifacts (demo recording links,
   explorer links, transaction hashes, CI run links from D6 onward). Pattern:
   [../evidence/README.md](../evidence/README.md).
2. The deliverable's `D<n>.md` **Evidence** section is updated to link those
   artifacts, and Stellar transaction hashes are written in-line.
3. The deliverables table in the repository README stays in sync with the
   same artifacts.

Each deliverable's **Measure** line is the completion measure the SCF panel
grades against, worded as in the submission; evidence is only ever appended,
never reworded after the fact.
