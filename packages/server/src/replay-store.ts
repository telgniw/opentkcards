import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  hashEvents,
  type Command,
  type GameEvent,
  type ReplayArtifact,
} from "@opencards/engine";

// crashed rooms append the command that crashed the engine so the file
// replays TO the crash and the command steps THROUGH it (same contract as
// the sim's failure records)
export type StoredReplay = ReplayArtifact & { crashCommand?: Command };

export function writeReplay(
  dir: string,
  code: string,
  artifact: StoredReplay,
  events: GameEvent[],
  now: () => Date = () => new Date(),
): string {
  mkdirSync(dir, { recursive: true });
  const stamp = now().toISOString().replace(/[:.]/g, "-");
  const path = join(dir, `${stamp}-${code}-${hashEvents(events)}.json`);
  writeFileSync(path, JSON.stringify(artifact) + "\n");
  return path;
}
