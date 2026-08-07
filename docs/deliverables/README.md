# Deliverables — tranche map + evidence process

One file per deliverable (`D1.md` … `D8.md`). Titles, scope sentences,
verification measures, and dates match the SCF Build submission. **Budget
figures live in the submission and are deliberately not mirrored in this
public repository** — deliverables, measures, and dates only.

## Tranche map

4-month timeline. Kickoff (T0): 1 Sept 2026, upon award approval. Week
offsets from T0 are the commitment; calendar dates assume the 1 Sept
kickoff.

| Tranche | Deliverables | Gate |
|---|---|---|
| 1 — MVP | D1, D2 | Donation flow running end-to-end in sandbox by week 6 (13 Oct 2026) |
| 2 — Testnet | D3, D4, D5 | Testnet phase complete by week 12 (24 Nov 2026) |
| 3 — Mainnet | D6, D7, D8 | Launch week 16 (22 Dec 2026); 14-day monitoring report by week 18 |

Follow-up SCF rounds (not graded in this Build): SDP as disbursement rail,
MoneyGram cash-out corridors, licensed-custody option for larger NGOs — see
the README's "Follow-up rounds" section.

## Evidence process

`docs/evidence/` is pre-created and currently empty — no deliverable has
completed. Verification per tranche is a file append, not a restructure:

1. When a tranche's deliverables complete, a `MILESTONE-<n>.md` delivery
   report lands in `docs/evidence/`, mapping each deliverable to its
   original verification measure, its status, and its artifacts (demo
   recording links, Stellar Expert / testnet explorer links, transaction
   hashes, CI run links from D4 onward). Pattern:
   [../evidence/README.md](../evidence/README.md).
2. The deliverable's `D<n>.md` **Evidence** section is updated to link
   those artifacts, and Stellar transaction hashes are written in-line.
3. The deliverables table in the repository README stays in sync with the
   same artifacts.

Each deliverable's **Verification** line is the completion measure the SCF
panel grades against; evidence is only ever appended, never reworded after
the fact.
