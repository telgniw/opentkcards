import { describe, expect, it } from "vitest";
import { runBatch } from "../src/batch.js";
import { fixtures } from "../../engine/test/fixtures.js";

describe("batch", () => {
  it("runs a small batch: all finish, all deterministic", async () => {
    const report = await runBatch({
      content: [fixtures],
      mode: "fx-mode",
      characters: ["fx-vanilla", "fx-bear", "fx-owl", "fx-martyr"],
      playerCounts: [2, 3, 4, 5, 6, 7, 8], // sweep every count: 5-8 caught the bear-immortality bug
      games: 21,
      baseSeed: 100,
      turnCap: 200,
    });
    expect(report.failures).toEqual([]);
    expect(report.completed).toBe(21);
  }, 60_000);
});
