import type { ContentModule, GameConfig } from "@opencards/engine";
import { hashEvents, replayArtifact } from "./replay.js";
import { runGame } from "./run-game.js";

export interface BatchOptions {
  content: ContentModule[];
  mode: string;
  characters: string[]; // cycled across seats, varied by game index
  playerCounts: number[];
  games: number;
  baseSeed: number;
  turnCap: number;
}

export interface BatchReport {
  completed: number;
  failures: { seed: number; error: string; artifact?: unknown }[];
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
  const report: BatchReport = { completed: 0, failures: [] };
  for (let i = 0; i < o.games; i++) {
    const seed = o.baseSeed + i;
    const count = o.playerCounts[i % o.playerCounts.length]!;
    const config: GameConfig = {
      content: o.content,
      mode: o.mode,
      players: Array.from({ length: count }, (_, s) => ({
        id: `p${s + 1}`,
        character: o.characters[(i + s) % o.characters.length]!,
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
    } catch (err) {
      report.failures.push({
        seed,
        error: String(err instanceof Error ? err.message : err),
        // StuckGameError / IllegalCommandError carry a replay artifact
        artifact: (err as { artifact?: unknown }).artifact,
      });
    }
  }
  return report;
}
