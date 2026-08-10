# Evidence

Currently empty — no deliverable has completed, and nothing is pre-filled
here that could be mistaken for a delivered artifact.

## Pattern

As each tranche delivers, this folder gains one delivery report per
milestone — `MILESTONE-1.md` (tranche 1, *Donations arrive on Stellar*:
D1–D2), `MILESTONE-2.md` (tranche 2, *Initiatives get their own wallets, and
can spend*: D3–D5), `MILESTONE-3.md` (tranche 3, *The pilot expands*: D6–D8)
— plus the raw artifacts they link (demo recordings, CI run links, exported
statements). Every report row maps a deliverable's **original completion
measure, verbatim** to its status and evidence, so a reviewer can grade the
tranche from this folder alone. Evidence is only ever appended, never
reworded after the fact.

Tranche 1 evidence is mainnet by design — that is what the deliverables
promise. Real-money transaction hashes start there, with the donation leg;
tranche 2 adds the initiative leg, validated on the test network before it is
cut over to live.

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
