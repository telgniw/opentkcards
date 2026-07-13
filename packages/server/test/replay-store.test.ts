import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeReplay } from "../src/replay-store.js";

const artifact = {
  engineVersion: "0.0.3",
  content: [{ id: "base-set", version: "0.0.2" }],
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
});
