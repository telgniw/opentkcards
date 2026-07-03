import { Game, type GameEvent } from "@opencards/engine";
import type { ReplayArtifact } from "./run-game.js";

export class ReplayDivergedError extends Error {
  constructor(readonly artifact: ReplayArtifact, code: string) {
    super(`replay diverged: ${code}`);
    this.name = "ReplayDivergedError";
  }
}

export function replayArtifact(a: ReplayArtifact): GameEvent[] {
  const game = Game.create(a.config);
  for (const cmd of a.commands) {
    const r = game.submit(cmd);
    if (!r.ok) throw new ReplayDivergedError(a, r.error.code);
  }
  return [...game.eventLog];
}

// FNV-1a over JSON lines; stable, dependency-free
export function hashEvents(events: GameEvent[]): string {
  let h = 0x811c9dc5;
  for (const e of events) {
    const line = JSON.stringify(e);
    for (let i = 0; i < line.length; i++) {
      h ^= line.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, "0");
}
