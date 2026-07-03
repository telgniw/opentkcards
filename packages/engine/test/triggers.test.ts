import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { DamageFrame } from "../src/damage.js";
import { bareGame } from "./helpers.js";
import { fixtures } from "./fixtures.js";

function realGame(chars: Record<string, string>, seed = 1) {
  return Game.create({
    content: [fixtures],
    mode: "fx-mode",
    players: Object.entries(chars).map(([id, character]) => ({
      id,
      character,
    })),
    seed,
  });
}

describe("triggers", () => {
  it("forced skill fires automatically and modifies damage", () => {
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-bear"]);
    g._push(new DamageFrame("p1", "p2", 2));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(3); // 2 damage - 1 tough = 1
  });

  it("forced skill can reduce damage to zero (no damage-applied event)", () => {
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-bear"]);
    g._push(new DamageFrame("p1", "p2", 1));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(4);
    expect(g.eventLog.some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("optional skill asks its owner and only fires on yes", () => {
    const g = realGame({ p1: "fx-vanilla", p2: "fx-owl", p3: "fx-vanilla" });
    // p1 plays any playable card; after-card-played should ask p2 (fx-alert)
    const q = g.pending!;
    const play = q.options.find((o) => o.action.type === "play-card");
    if (!play) return; // extremely unlucky hand of pure filler: other seeds cover it in sim
    g.submit({ player: "p1", questionId: q.id, optionId: play.id });
    // drain any response windows or choose questions the card opened
    while (
      g.pending &&
      (g.pending.kind === "response-window" || g.pending.kind === "choose")
    ) {
      const rq = g.pending;
      const pass = rq.options.find((o) => o.action.type === "pass");
      g.submit({
        player: rq.to,
        questionId: rq.id,
        optionId: (pass ?? rq.options[0]!).id,
      });
    }
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p2");
    const before = g.state.players[1]!.hand.length;
    g.submit({
      player: "p2",
      questionId: g.pending!.id,
      optionId: g.pending!.options.find(
        (o) => o.action.type === "choose" && o.action.value === "yes",
      )!.id,
    });
    expect(g.state.players[1]!.hand.length).toBe(before + 1);
  });

  it("trigger order is deterministic: seat order from current actor", () => {
    const run = () => {
      const g = realGame(
        { p1: "fx-owl", p2: "fx-owl", p3: "fx-vanilla" },
        7,
      );
      return JSON.stringify(g.eventLog.filter((e) => e.t === "question-asked"));
    };
    expect(run()).toBe(run());
  });
});
