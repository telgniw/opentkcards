import { ENGINE_VERSION } from "./version.js";
import { Game, type GameConfig } from "./game.js";
import type { ContentModule } from "./content.js";
import type { Command } from "./questions.js";
import type { GameEvent } from "./events.js";

export interface ContentDescriptor {
  id: string;
  version: string;
}

// Schema v1. content is referenced, never inlined: card definitions contain
// functions, so the loader reconstructs modules from descriptors.
export interface ReplayArtifact {
  engineVersion: string;
  content: ContentDescriptor[];
  config: Omit<GameConfig, "content">;
  commands: Command[];
}

export function makeArtifact(cfg: GameConfig, commands: Command[]): ReplayArtifact {
  const { content, ...config } = cfg;
  return {
    engineVersion: ENGINE_VERSION,
    content: content.map((m) => ({ id: m.id, version: m.version })),
    config,
    commands: [...commands],
  };
}

export class ReplayVersionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReplayVersionError";
  }
}

export class ReplayDivergedError extends Error {
  constructor(readonly artifact: ReplayArtifact, code: string) {
    super(`replay diverged: ${code}`);
    this.name = "ReplayDivergedError";
  }
}

// Version-gated replay that hands back the whole Game (state, registry,
// event log) — the seam analysis tools build on. replayArtifact remains the
// events-only convenience wrapper.
export function replayToGame(a: ReplayArtifact, content: ContentModule[]): Game {
  if (a.engineVersion !== ENGINE_VERSION)
    throw new ReplayVersionError(
      `artifact engine ${a.engineVersion}, running ${ENGINE_VERSION}`,
    );
  for (const d of a.content) {
    const m = content.find((x) => x.id === d.id);
    if (!m || m.version !== d.version)
      throw new ReplayVersionError(
        `artifact needs content ${d.id}@${d.version}, got ${m ? m.version : "nothing"}`,
      );
  }
  const game = Game.create({ ...a.config, content });
  for (const cmd of a.commands) {
    const r = game.submit(cmd);
    if (!r.ok) throw new ReplayDivergedError(a, r.error.code);
  }
  return game;
}

export function replayArtifact(a: ReplayArtifact, content: ContentModule[]): GameEvent[] {
  return [...replayToGame(a, content).eventLog];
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
