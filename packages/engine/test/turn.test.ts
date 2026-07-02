import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { fixtures } from "./fixtures.js";

function newGame(seed = 1, players = ["p1", "p2", "p3"]) {
  return Game.create({
    content: [fixtures],
    mode: "fx-mode",
    players: players.map((id) => ({ id, character: "fx-vanilla" })),
    seed,
  });
}

describe("game setup and turn flow", () => {
  it("deals starting hands and asks p1 for a play-phase action", () => {
    const g = newGame();
    // 4 starting cards, then fx-mode draw phase draws 2 more
    expect(g.viewFor("p1").yourHand.length).toBe(6);
    expect(g.pending?.to).toBe("p1");
    expect(g.pending?.kind).toBe("play-phase-action");
    expect(g.eventLog.filter((e) => e.t === "turn-started")).toHaveLength(1);
  });

  it("pass advances through discard phase to the next player's turn", () => {
    const g = newGame();
    const pass = g.pending!.options.find((o) => o.action.type === "pass")!;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: pass.id });
    // fx-mode hand limit is current hp (4) < 6 cards, so p1 must discard 2
    while (g.pending?.kind === "discard-to-limit") {
      const q = g.pending;
      g.submit({ player: "p1", questionId: q.id, optionId: q.options[0]!.id });
    }
    expect(g.pending?.to).toBe("p2");
    expect(g.pending?.kind).toBe("play-phase-action");
  });

  it("reshuffles discard into draw when the draw pile empties", () => {
    const g = newGame(3, ["p1", "p2"]);
    // pass-only turns cycle cards to the discard pile until the draw pile
    // empties; ~3 questions per turn, so 120 iterations is ample
    for (let i = 0; i < 120 && !g.eventLog.some((e) => e.t === "deck-reshuffled"); i++) {
      const q = g.pending!;
      const pass = q.options.find((o) => o.action.type === "pass");
      g.submit({
        player: q.to,
        questionId: q.id,
        optionId: (pass ?? q.options[0]!).id,
      });
    }
    expect(g.eventLog.some((e) => e.t === "deck-reshuffled")).toBe(true);
  });

  it("same seed and commands give identical event logs", () => {
    const run = (seed: number) => {
      const g = newGame(seed);
      for (let i = 0; i < 30 && g.pending; i++) {
        const q = g.pending;
        const pass = q.options.find((o) => o.action.type === "pass");
        g.submit({
          player: q.to,
          questionId: q.id,
          optionId: (pass ?? q.options[0]!).id,
        });
      }
      return JSON.stringify(g.eventLog);
    };
    expect(run(11)).toBe(run(11));
    expect(run(11)).not.toBe(run(12)); // the seed is load-bearing
  });

  it("turn order wraps around the ring", () => {
    const g = newGame();
    const passTurn = (p: string) => {
      const q = g.pending!;
      const pass = q.options.find((o) => o.action.type === "pass")!;
      g.submit({ player: p, questionId: q.id, optionId: pass.id });
      while (g.pending?.kind === "discard-to-limit") {
        const dq = g.pending;
        g.submit({ player: dq.to, questionId: dq.id, optionId: dq.options[0]!.id });
      }
    };
    passTurn("p1");
    passTurn("p2");
    passTurn("p3");
    expect(g.pending?.to).toBe("p1");
    expect(g.eventLog.filter((e) => e.t === "turn-started")).toHaveLength(4);
  });
});
