import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeReplay, type StoredReplay } from "../src/replay-store.js";
import { ENGINE_VERSION, type GameEvent } from "@opencards/engine";

const artifact = {
  engineVersion: ENGINE_VERSION,
  content: [{ id: "base-set", version: "0.0.3" }],
  config: { mode: "hidden-roles", players: [], seed: 1 },
  commands: [],
};

describe("writeReplay", () => {
  it("writes one JSON file named stamp-code-hash and returns its path", () => {
    const dir = mkdtempSync(join(tmpdir(), "replays-"));
    const path = writeReplay(dir, "ABCDE", artifact, [], () => new Date("2026-07-13T12:00:00Z"));
    expect(readdirSync(dir)).toHaveLength(1);
    expect(path).toMatch(/2026-07-13T12-00-00-000Z-ABCDE-[0-9a-f]{8}\.json$/);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(artifact);
  });

  it("creates the directory if missing", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "replays-")), "nested", "deep");
    const path = writeReplay(dir, "ABCDE", artifact, [], () => new Date("2026-07-13T12:00:00Z"));
    expect(readFileSync(path, "utf8")).toContain("hidden-roles");
  });

  it("round-trips crashCommand on a crashed-room record", () => {
    const dir = mkdtempSync(join(tmpdir(), "replays-"));
    const crashed: StoredReplay = {
      ...artifact,
      crashCommand: { player: "seat-0", questionId: "q1", optionId: "x" },
    };
    const path = writeReplay(dir, "ABCDE", crashed, [], () => new Date("2026-07-13T12:00:00Z"));
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(crashed);
  });

  it("derives the filename hash from the event log", () => {
    const clock = () => new Date("2026-07-13T12:00:00Z");
    const events = [{ t: "game-started", players: [] }] as unknown as GameEvent[];
    const a = writeReplay(mkdtempSync(join(tmpdir(), "replays-")), "ABCDE", artifact, [], clock);
    const b = writeReplay(mkdtempSync(join(tmpdir(), "replays-")), "ABCDE", artifact, events, clock);
    const hash = (p: string) => /([0-9a-f]{8})\.json$/.exec(p)![1];
    expect(hash(a)).not.toBe(hash(b));
  });
});
