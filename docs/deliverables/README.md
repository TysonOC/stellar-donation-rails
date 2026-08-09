# Deliverables — tranche map + evidence process

One file per deliverable (`D1.md` … `D8.md`). Titles, scope sentences,
completion measures, dates and amounts match the SCF Build submission as
filed (9 Aug 2026).

## Tranche map

4-month timeline. Kickoff (T0): 1 Sept 2026, upon award approval. Week
offsets from T0 are the commitment; calendar dates assume the 1 Sept kickoff.

Tranches are named for what they prove. The SCF gate each one maps to is in
parentheses.

| Tranche | Deliverables | Amount | What it proves |
|---|---|---|---|
| 1 — **Donations arrive on Stellar** (MVP gate) | D1, D2 | $15,200 | Fiat donation → stablecoin → the Foundation's own non-custodial Stellar wallet, complete flow, sandbox only. Functionally complete by week 6 (13 Oct 2026); no real money. |
| 2 — **Initiatives get their own wallets, and can spend** (testnet gate) | D3, D4, D5 | $22,800 | Organizations create their own multi-sig wallets; the two pilot initiatives go live and receive real donations; money leaves an organizer's own wallet into local fiat. Complete by week 12 (24 Nov 2026). Real money starts here. |
| 3 — **The pilot expands** (mainnet gate) | D6, D7, D8 | $30,400 | Repeatability and accountability: onboarding with no engineers in the loop, further initiatives funded end to end, and board- and auditor-facing reporting over on-chain funds. Week 16 (22 Dec 2026); 14-day monitoring report by week 18. |

| Deliverable | Week · date | Amount |
|---|---|---|
| Kickoff / setup — environments, partner contracting, Foundation KYB, scaffolding | on award acceptance | $7,600 |
| [D1](D1.md) — Fiat donation rail (sandbox) | week 3 · 22 Sept 2026 | $7,800 |
| [D2](D2.md) — Stellar transaction layer + traceability ledger | week 6 · 13 Oct 2026 | $7,400 |
| [D3](D3.md) — Organizations create their own wallets | week 9 · 3 Nov 2026 | $9,800 |
| [D4](D4.md) — Two pilot initiatives live with real donations | week 11 · 17 Nov 2026 | $7,600 |
| [D5](D5.md) — Global off-ramp from the organizer's own wallet | week 12 · 24 Nov 2026 | $5,400 |
| [D6](D6.md) — Self-serve onboarding | week 14 · 8 Dec 2026 | $11,400 |
| [D7](D7.md) — Additional initiatives onboarded and funded | week 15 · 15 Dec 2026 | $9,200 |
| [D8](D8.md) — Accountability layer + monitoring | week 16 · 22 Dec 2026 (monitoring to week 18) | $9,800 |

Total: **$76,000 in XLM**.

Real money starts in tranche 2 — the cutover to production sits inside that
tranche rather than at the end of the grant, so the pilot initiatives are
receiving live donations while there is still runway to harden the platform.
Tranche 3 is genuinely new work: what tranche 2 hand-runs for two initiatives
becomes a self-serve path anyone can follow.

**Before D1** (on award acceptance): environment and production setup,
partner contracting, Foundation KYB, and project scaffolding. Real work with
real lead time, and a prerequisite for D1 rather than part of it.

Scope: **stablecoin and fiat, global by design.** Nothing in the architecture
is currency- or country-specific, and the first two initiatives are in the
Netherlands and in Namibia. Mass payouts (the Stellar Disbursement Platform)
are a future item with no use case in this grant; a physical cash-out
corridor (e.g. MoneyGram) is optional exploration inside D7 with no budget
line; licensed custody for larger NGOs is a later milestone.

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
