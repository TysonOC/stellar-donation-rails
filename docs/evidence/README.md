# Evidence

Currently empty — no deliverable has completed, and nothing is pre-filled
here that could be mistaken for a delivered artifact.

## Pattern

As each tranche delivers, this folder gains one delivery report per
milestone — `MILESTONE-1.md` (tranche 1, *MVP*: D1–D2), `MILESTONE-2.md`
(tranche 2, *Testnet*: D3–D5), `MILESTONE-3.md` (tranche 3, *Mainnet*: D6–D7)
— plus the raw artifacts they link (demo recordings, CI run links, exported
statements). Every report row maps a deliverable's **original completion
measure, verbatim** to its status and evidence, so a reviewer can grade the
tranche from this folder alone. Evidence is only ever appended, never
reworded after the fact.

Tranche 1 evidence covers the full chain end to end — donation, Foundation
wallet arrival, on-chain disbursement, off-ramp to fiat — with every Stellar
transaction hash and every Bridge transfer record published. The aim is for
the donation leg to be on mainnet as early as possible within that tranche,
so real-money hashes start there.

Each report follows this template:

```markdown
# Milestone <n> delivery report — Tranche <n>: <name>

Delivered: <date> · Deliverables: D<a>–D<b>

| Deliverable | Original measure (verbatim) | Status | Evidence |
|---|---|---|---|
| D<a> — <title> | <measure from docs/deliverables/D<a>.md> | Complete / Partial (explained below) | tx hash(es), explorer links, demo recording link, CI run link |

## Transaction references

<hash — explorer link — what it proves, one line each>

## Notes / deviations

<anything that differs from the submission, stated plainly>
```

The same artifacts are linked from each deliverable's file in
[../deliverables/](../deliverables/) and from the repository README's
deliverables table.
