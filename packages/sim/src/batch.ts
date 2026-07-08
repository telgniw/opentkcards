import type { ContentModule, GameConfig } from "@opencards/engine";
import { hashEvents, replayArtifact } from "./replay.js";
import { runGame } from "./run-game.js";

export interface BatchOptions {
  content: ContentModule[];
  mode: string;
  characters: string[]; // pool sampled without replacement per game, seeded
  playerCounts: number[];
  games: number;
  baseSeed: number;
  turnCap: number;
}

export interface BatchReport {
  completed: number;
  failures: { seed: number; error: string; artifact?: unknown }[];
  stats: { avgTurns: number; winsByFaction: Record<string, number> };
}

// sim-side rng (decoupled from the engine's): tiny LCG is enough for sampling
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function sampleCharacters(pool: string[], count: number, seed: number): string[] {
  if (pool.length < count)
    throw new Error("characters pool smaller than player count");
  const arr = [...pool];
  const rnd = lcg(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr.slice(0, count);
}

// The failure class this runner uniquely exists to catch must also ship a
// replayable artifact, like StuckGameError/IllegalCommandError do.
export class DeterminismError extends Error {
  constructor(readonly artifact: unknown, live: string, replayed: string) {
    super(`determinism violated: live ${live} replay ${replayed}`);
    this.name = "DeterminismError";
  }
}

export async function runBatch(o: BatchOptions): Promise<BatchReport> {
  const report: BatchReport = {
    completed: 0,
    failures: [],
    stats: { avgTurns: 0, winsByFaction: {} },
  };
  let turnsTotal = 0;
  for (let i = 0; i < o.games; i++) {
    const seed = o.baseSeed + i;
    const count = o.playerCounts[i % o.playerCounts.length]!;
    // arbitrary affine offset: derives a sampling seed from the game seed
    // that isn't the game seed itself, so character order and gameplay
    // randomness (both seeded from `seed`) don't correlate game-to-game
    const chars = sampleCharacters(o.characters, count, seed * 7 + 13);
    const config: GameConfig = {
      content: o.content,
      mode: o.mode,
      players: Array.from({ length: count }, (_, s) => ({
        id: `p${s + 1}`,
        character: chars[s]!,
      })),
      seed,
    };
    try {
      const result = await runGame(config, {
        agentSeed: seed,
        turnCap: o.turnCap,
      });
      const replayed = hashEvents(replayArtifact(result.artifact));
      const live = hashEvents(result.events);
      if (replayed !== live)
        throw new DeterminismError(result.artifact, live, replayed);
      report.completed++;
      turnsTotal += result.turns;
      const winnerRoles = new Set(
        result.winners.map((w) => result.roles[w] ?? "none"),
      );
      const faction = winnerRoles.has("rebel")
        ? "rebel"
        : winnerRoles.has("traitor")
          ? "traitor"
          : "leader";
      report.stats.winsByFaction[faction] =
        (report.stats.winsByFaction[faction] ?? 0) + 1;
    } catch (err) {
      report.failures.push({
        seed,
        error: String(err instanceof Error ? err.message : err),
        // StuckGameError / IllegalCommandError carry a replay artifact
        artifact: (err as { artifact?: unknown }).artifact,
      });
    }
  }
  report.stats.avgTurns = report.completed > 0 ? turnsTotal / report.completed : 0;
  return report;
}
