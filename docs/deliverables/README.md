# Deliverables — tranche → milestone map + evidence process

One file per deliverable (`D1.md` … `D9.md`). Titles, scope sentences,
completion measures, dates, and budgets are copied verbatim from the SCF Build
submission — the deliverable files and the submission are the same text by
construction.

## Tranche → milestone map

As mapped in the submission's Product & Services section: Tranches 1+2 =
Milestone 1 (donation acceptance on-chain), Tranche 3 = Milestone 2
(disbursement and spending); M3 (SDP / MoneyGram / Privy) = follow-up SCF
rounds.

| Tranche | Deliverables | Milestone | Budget | Timeline anchor |
|---|---|---|---|---|
| 1 | D1, D2, D3 | M1 — donation acceptance on-chain | $22,400 | Kickoff (T0): 1 Sept 2026, upon award approval. MVP live by week 6: donation flows running end-to-end in sandbox. |
| 2 | D4, D5, D6 | M1 — donation acceptance on-chain | $28,600 | Testnet phase complete by week 12. |
| 3 | D7, D8, D9 | M2 — disbursement and spending | $38,800 | Launch 22 Dec 2026 (week 16); monitoring report week 18 (early Jan 2027). |
| **Total** | D1–D9 | | **$89,800** | |

Week offsets from T0 are the commitment; calendar dates assume a 1 Sept 2026
kickoff upon award approval.

Tranche 1 verifiability note (from the submission, verbatim): "If Bridge
sandbox transactions do not settle on a public chain, we publish the raw
Bridge API transaction records in the repository instead, so reviewers know
exactly what is checkable."

## Evidence process

`docs/evidence/` is pre-created and currently empty — no deliverable has
completed. Verification per tranche is a file append, not a restructure:

1. When a deliverable completes, its artifacts land in `docs/evidence/`
   (demo recording links, Stellar Expert / testnet explorer links, raw Bridge
   API transaction records where the sandbox leg is not on a public chain,
   CI run links from D5 onward).
2. The deliverable's `D<n>.md` **Evidence** section is updated to link those
   artifacts, and Stellar transaction hashes are written in-line.
3. The Evidence column of the deliverables table in the repository README
   links to the same artifacts.

Each deliverable's "Done when" line is the completion measure the SCF panel
grades against; evidence is only ever appended, never reworded after the fact.
