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
    // C3 final (Task 15 reconciles the interim per-task notes this comment
    // used to carry — see git history for that trail if the blow-by-blow
    // ever matters again). These are the milestone's final numbers, not the
    // pre-C3 baseline's (10-character roster, no judgment mechanic, no suit
    // overrides); three kinds of C3 changes moved seeded play away from that
    // baseline: new timing points and view modifiers existing characters now
    // act on (on-card-targeted's suit-view/lock-response hooks feeding
    // spades-as-hearts and judgment-no-dodge; on-judgment-revealed and
    // after-judgment feeding the JudgmentFrame skills below them); new
    // judgment skills themselves (judgment-no-dodge, judged-retaliation,
    // replace-judgment, claim-judgment); and the character pool growing from
    // 10 to 16 (avenger, raider, admiral, sovereign, diverter, idler joined
    // in that order), which reshuffles who a fixed seed deals to which seat.
    // The rule above still stands: the next change that shifts these numbers
    // updates them deliberately, alongside that change, with the reason
    // recorded here.
    expect(report.stats.winsByRole).toEqual({ rebel: 5, leader: 5 });
    expect(report.stats.avgTurns).toBeCloseTo(32.4, 10);
    // same seed, same report: the whole report object is deterministic
    expect(await runBatch(opts)).toEqual(report);
  });
});
