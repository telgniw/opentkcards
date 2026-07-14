# @opencards/sim

Seeded self-play batch harness for `@opencards/engine` and
`@opencards/base-set`. Runs many complete games with random agents,
checks each one's replay for determinism, and reports aggregate outcome
stats — the main regression gate for engine and content changes.

## Run

    pnpm sim --games 500 --seed 1

Flags: `--games` (default 500), `--seed` (default 1, the base seed;
game `i` uses `seed + i`).

## Replay audit

    pnpm sim replay <artifact.json>

Re-runs a recorded replay artifact through the engine and prints every
played card's fate (when it left the resolution zone, where it went),
response plays, card conservation, and end-of-game leftovers. A
game-ending card remaining in the resolution zone is reported as
informational, not a failure, and an unfinished (truncated) artifact
audits normally with finished=false in the report.

Exit codes: 0 audit ran and found no stranded cards; 1 stranded cards
found; 2 usage error; 3 tool failure (unreadable file, version mismatch,
diverged replay).
