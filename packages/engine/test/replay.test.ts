import { describe, expect, it } from "vitest";
import { ENGINE_VERSION, Game, RandomAgent, type Command } from "../src/index.js";
import {
  hashEvents,
  makeArtifact,
  replayArtifact,
  replayToGame,
  ReplayDivergedError,
  ReplayVersionError,
} from "../src/replay.js";
import { fixtures } from "./fixtures.js";

const CONFIG = {
  content: [fixtures],
  mode: "fx-mode",
  players: [
    { id: "p1", character: "fx-vanilla" },
    { id: "p2", character: "fx-vanilla" },
  ],
  seed: 7,
};

async function runToEnd() {
  const game = Game.create(CONFIG);
  const agent = new RandomAgent(42);
  const commands: Command[] = [];
  let guard = 0;
  while (!game.finished && game.pending && guard++ < 5000) {
    const q = game.pending;
    const view = game.viewFor(q.to);
    const a = await agent.decide(view, view.pending!.question!);
    const cmd = { player: q.to, questionId: a.questionId, optionId: a.optionId };
    const r = game.submit(cmd);
    if (!r.ok) throw new Error(r.error.code);
    commands.push(cmd);
  }
  return { game, commands };
}

describe("replay artifacts", () => {
  it("round-trips: artifact + content replays to the identical event hash", async () => {
    const { game, commands } = await runToEnd();
    const artifact = makeArtifact(CONFIG, commands);
    expect(JSON.parse(JSON.stringify(artifact))).toEqual(artifact); // serializable
    expect(artifact.engineVersion).toBe(ENGINE_VERSION);
    expect(artifact.content).toEqual([{ id: "fx", version: "0.0.1" }]);
    const events = replayArtifact(artifact, [fixtures]);
    expect(hashEvents(events)).toBe(hashEvents([...game.eventLog]));
  });

  it("fails fast on engine version mismatch", async () => {
    const { commands } = await runToEnd();
    const artifact = { ...makeArtifact(CONFIG, commands), engineVersion: "9.9.9" };
    expect(() => replayArtifact(artifact, [fixtures])).toThrow(ReplayVersionError);
  });

  it("fails fast when a content module is missing or version-mismatched", async () => {
    const { commands } = await runToEnd();
    const artifact = makeArtifact(CONFIG, commands);
    expect(() => replayArtifact(artifact, [])).toThrow(ReplayVersionError);
    expect(() =>
      replayArtifact(artifact, [{ ...fixtures, version: "0.0.2" }]),
    ).toThrow(ReplayVersionError);
  });

  it("throws ReplayDivergedError when a command is rejected mid-replay", async () => {
    const { commands } = await runToEnd();
    expect(commands.length).toBeGreaterThan(0); // guard: a corrupt command must exist to reject
    const corrupted = [...commands];
    corrupted[0] = { ...corrupted[0]!, optionId: "no-such-option" };
    const artifact = makeArtifact(CONFIG, corrupted);
    expect(() => replayArtifact(artifact, [fixtures])).toThrow(ReplayDivergedError);
  });

  it("replayToGame returns the finished game behind replayArtifact", async () => {
    const config = {
      content: [fixtures],
      mode: "fx-mode",
      players: [
        { id: "a", character: "fx-vanilla" },
        { id: "b", character: "fx-bear" },
      ],
      seed: 7,
    };
    const game = Game.create(config);
    const agents = new Map([
      ["a", new RandomAgent(1)],
      ["b", new RandomAgent(2)],
    ]);
    const commands: Command[] = [];
    for (let i = 0; i < 5000 && !game.finished && game.pending; i++) {
      const q = game.pending;
      const view = game.viewFor(q.to);
      const a = await agents.get(q.to)!.decide(view, view.pending!.question!);
      const cmd: Command = { player: q.to, questionId: a.questionId, optionId: a.optionId };
      if (!game.submit(cmd).ok) throw new Error("agent picked illegal option");
      commands.push(cmd);
    }
    expect(game.finished).toBe(true);
    const artifact = makeArtifact(config, commands);
    const replayed = replayToGame(artifact, [fixtures]);
    expect(replayed.finished).toBe(true);
    expect(replayed.eventLog).toEqual(game.eventLog);
    expect(replayed.state.winners).toEqual([...game.winners]);
  });
});
