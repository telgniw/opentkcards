import { describe, expect, it } from "vitest";
import { runGame } from "../src/run-game.js";
import { replayArtifact, hashEvents } from "../src/replay.js";
import { fixtures } from "../../engine/test/fixtures.js";

const config = (seed: number) => ({
  content: [fixtures],
  mode: "fx-mode",
  players: ["p1", "p2", "p3", "p4"].map((id) => ({
    id,
    character: "fx-vanilla",
  })),
  seed,
});

describe("self-play", () => {
  it("a random game runs to completion or the turn cap fails loudly", async () => {
    const result = await runGame(config(1), { agentSeed: 1, turnCap: 200 });
    expect(result.finished).toBe(true);
    expect(result.artifact.commands.length).toBeGreaterThan(0);
  }, 20_000);

  it("same seeds produce identical event-log hashes", async () => {
    const a = await runGame(config(2), { agentSeed: 9, turnCap: 200 });
    const b = await runGame(config(2), { agentSeed: 9, turnCap: 200 });
    expect(hashEvents(a.events)).toBe(hashEvents(b.events));
  }, 20_000);

  it("replaying an artifact reproduces the exact event log", async () => {
    const live = await runGame(config(3), { agentSeed: 4, turnCap: 200 });
    const replayed = replayArtifact(live.artifact);
    expect(hashEvents(replayed)).toBe(hashEvents(live.events));
  }, 20_000);

  it("the turn cap fails loudly and ships its artifact", async () => {
    await expect(
      runGame(config(5), { agentSeed: 2, turnCap: 1 }),
    ).rejects.toMatchObject({
      name: "StuckGameError",
      artifact: { engineVersion: expect.any(String) },
    });
  }, 20_000);

  it("the agent seed is load-bearing: different bots, different game", async () => {
    const a = await runGame(config(6), { agentSeed: 1, turnCap: 200 });
    const b = await runGame(config(6), { agentSeed: 2, turnCap: 200 });
    expect(hashEvents(a.events)).not.toBe(hashEvents(b.events));
  }, 20_000);
});
