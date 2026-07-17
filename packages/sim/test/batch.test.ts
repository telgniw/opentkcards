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
    // fx-mode's winner vocabulary (fx-lord/fx-agent) must not leak into the
    // hidden-roles buckets: wins land keyed by the winners' actual role set
    const buckets = Object.keys(report.stats.winsByRole);
    expect(buckets).not.toContain("leader");
    expect(buckets.every((k) => k.startsWith("fx-"))).toBe(true);
    const fxWins = Object.values(report.stats.winsByRole).reduce((a, b) => a + b, 0);
    expect(fxWins).toBe(21);
  }, 60_000);

  it("runs base-set games and reports stats", async () => {
    const { baseSet, CHARACTER } = await import("@opencards/base-set");
    const opts = {
      content: [baseSet],
      mode: "hidden-roles",
      characters: Object.values(CHARACTER),
      playerCounts: [4, 5, 6, 7, 8],
      games: 10,
      baseSeed: 100,
      turnCap: 200,
    };
    const report = await runBatch(opts);
    expect(report.completed).toBe(10);
    expect(report.failures).toEqual([]);
    // exact snapshot for this fixed seed. An intentional engine or content
    // change is EXPECTED to shift these numbers; update them deliberately
    // (and only) alongside such a change — an unexplained drift here means
    // determinism broke.
    // Updated for Task 5 (spades-as-hearts): the deflector's damage-redirect
    // now treats spade hand cards as heart fuel too, changing bot behavior
    // and downstream seeded outcomes for this fixed seed. Interim policy —
    // Task 15 reconciles content-driven golden drift.
    // Updated again for Task 7 (judgment-no-dodge): the horseman now judges
    // his own attacks and can lock a target's dodge, changing bot behavior
    // (and downstream seeded outcomes) for this fixed seed. Interim policy
    // still applies.
    // Updated again for Task 9 (judged-retaliation): the avenger joins the
    // character pool, shifting seeded deals for every player count. Interim
    // policy still applies.
    // Updated again for Task 10 (draw-raid): the raider joins the character
    // pool (12 total now), shifting seeded deals for every player count.
    // Interim policy still applies.
    // Updated again for Task 11 (draw-plus-one): the admiral joins the
    // character pool (13 total now), shifting seeded deals for every player
    // count. Interim policy still applies.
    // Updated again for Task 12 (rescue-boost): the sovereign joins the
    // character pool (14 total now), shifting seeded deals for every player
    // count. Interim policy still applies.
    // Updated again for Task 13 (attack-divert): the diverter joins the
    // character pool (15 total now), shifting seeded deals for every player
    // count. Interim policy still applies (Task 15 reconciles).
    // Updated again for Task 14 (attack-toll): the idler joins the character
    // pool (16 total, FINAL), shifting seeded deals for every player count.
    // Task 15 reconciles content-driven golden drift.
    expect(report.stats.winsByRole).toEqual({ rebel: 5, leader: 5 });
    expect(report.stats.avgTurns).toBeCloseTo(32.4, 10);
    // same seed, same report: the whole report object is deterministic
    expect(await runBatch(opts)).toEqual(report);
  });
});
