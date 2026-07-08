import { describe, expect, it } from "vitest";
import { runBatch } from "../src/batch.js";
import { fixtures } from "../../engine/test/fixtures.js";

describe("batch", () => {
  it("runs a small batch: all finish, all deterministic", async () => {
    const report = await runBatch({
      content: [fixtures],
      mode: "fx-mode",
      // padded to 8 entries (repeats) so the pool covers the max seat count
      // below: sampleCharacters needs pool.length >= count, not distinct ids
      characters: [
        "fx-vanilla", "fx-bear", "fx-owl", "fx-martyr",
        "fx-vanilla", "fx-bear", "fx-owl", "fx-martyr",
      ],
      playerCounts: [2, 3, 4, 5, 6, 7, 8], // sweep every count: 5-8 caught the bear-immortality bug
      games: 21,
      baseSeed: 100,
      turnCap: 200,
    });
    expect(report.failures).toEqual([]);
    expect(report.completed).toBe(21);
  }, 60_000);

  it("runs base-set games and reports stats", async () => {
    const { baseSet, CHARACTER } = await import("@opencards/base-set");
    const report = await runBatch({
      content: [baseSet],
      mode: "hidden-roles",
      characters: Object.values(CHARACTER),
      playerCounts: [4, 5, 6, 7, 8],
      games: 10,
      baseSeed: 100,
      turnCap: 200,
    });
    expect(report.completed).toBe(10);
    expect(report.failures).toEqual([]);
    expect(report.stats.avgTurns).toBeGreaterThan(0);
    const totalWins = Object.values(report.stats.winsByFaction).reduce((a, b) => a + b, 0);
    expect(totalWins).toBe(10);
  });
});
