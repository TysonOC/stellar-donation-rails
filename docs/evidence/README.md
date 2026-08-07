# Evidence

Currently empty — no deliverable has completed, and nothing is pre-filled
here that could be mistaken for a delivered artifact.

## Pattern

As each tranche delivers, this folder gains one delivery report per
milestone — `MILESTONE-1.md` (Tranche 1: D1–D2), `MILESTONE-2.md`
(Tranche 2: D3–D5), `MILESTONE-3.md` (Tranche 3: D6–D8) — plus the raw
artifacts they link (demo recordings, CI run links). Every report row maps
a deliverable's **original verification measure, verbatim** to its status
and evidence, so a reviewer can grade the tranche from this folder alone.
Evidence is only ever appended, never reworded after the fact.

Each report follows this template:

```markdown
# Milestone <n> delivery report — Tranche <n> (<name>)

Delivered: <date> · Deliverables: D<a>–D<b>

| Deliverable | Original verification measure (verbatim) | Status | Evidence |
|---|---|---|---|
| D<a> — <title> | <measure from docs/deliverables/D<a>.md> | Complete / Partial (explained below) | tx hash(es), Stellar Expert / explorer links, demo recording link, CI run link |

## Transaction references

<hash — explorer link — what it proves, one line each>

## Notes / deviations

<anything that differs from the submission, stated plainly>
```

The same artifacts are linked from each deliverable's file in
[../deliverables/](../deliverables/) and from the repository README's
deliverables table.
