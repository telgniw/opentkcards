import { describe, expect, it } from "vitest";
import { baseSet, CHARACTER } from "@opencards/base-set";
import { runGame } from "../src/run-game.js";
import { auditArtifact, formatReport } from "../src/audit.js";

describe("auditArtifact", () => {
  it("replays an artifact and accounts for every card", async () => {
    // if this seed ever produces a StuckGameError, bump it to the next
    // integer that finishes and keep that — determinism matters, not the value
    const result = await runGame(
      {
        content: [baseSet],
        mode: "hidden-roles",
        players: [
          { id: "seat-0", character: CHARACTER.warlord },
          { id: "seat-1", character: CHARACTER.deflector },
          { id: "seat-2", character: CHARACTER.berserker },
          { id: "seat-3", character: CHARACTER.reaver },
        ],
        seed: 1,
      },
      { agentSeed: 7, turnCap: 400 },
    );
    const report = auditArtifact(result.artifact, [baseSet]);
    expect(report.finished).toBe(true);
    expect(report.winners.length).toBeGreaterThan(0);
    expect(report.commands).toBe(result.artifact.commands.length);
    expect(report.conservation.ok).toBe(true);
    expect(report.conservation.counted).toBe(report.conservation.expected);
    expect(report.plays.length).toBeGreaterThan(0);
    // every play either exited the resolution zone or is an end-of-game
    // leftover (a game-ending card stays there by design — backlog E6)
    expect(report.stranded).toEqual([]);
    for (const p of report.plays) expect(p.exit !== null || p.atGameEnd).toBe(true);
    // the formatter is pure and covers the headline numbers
    const text = formatReport(report).join("\n");
    expect(text).toContain(`conservation ${report.conservation.counted}/${report.conservation.expected}`);
    expect(text).toContain("finished=true");

    // a truncated artifact (the StuckGameError shape) is an unfinished but
    // defect-free game: replaying a prefix of a valid game's commands is
    // always a valid partial game, so it must audit clean (exit-0 semantics)
    const truncated = {
      ...result.artifact,
      commands: result.artifact.commands.slice(0, Math.floor(result.artifact.commands.length / 2)),
    };
    const partial = auditArtifact(truncated, [baseSet]);
    expect(partial.finished).toBe(false);
    expect(partial.stranded).toEqual([]);
    expect(partial.conservation.ok).toBe(true);
  });
});
