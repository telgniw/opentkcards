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

The game server persists every finished game as a replay artifact under
its `--replays` directory (see `packages/server`); bridge and terminal
playtests produce them there.

Exit codes: 0 audit ran and found no defects; 1 defects found (stranded
cards or a conservation violation); 2 usage error; 3 tool failure
(unreadable file, bad JSON, version mismatch, diverged replay).
