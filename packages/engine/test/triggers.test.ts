import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { DamageFrame } from "../src/damage.js";
import { fireTriggers } from "../src/triggers.js";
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
    // avoid options targeting p2: killing the owl would remove the very
    // skill-offer this test asserts (fx-bolt made that reachable at seed 1)
    const play = q.options.find(
      (o) => o.action.type === "play-card" && !o.action.targets.includes("p2"),
    );
    expect(play).toBeDefined(); // fail loudly instead of passing vacuously
    g.submit({ player: "p1", questionId: q.id, optionId: play!.id });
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

  it("two skill-offers from one seam arrive in seat order; no is a no-op", () => {
    const g = bareGame(["p1", "p2", "p3"], ["fx-owl", "fx-owl", "fx-vanilla"]);
    fireTriggers(g, "after-card-played", {
      playedCard: {
        player: "p3",
        card: { instanceId: 99, defId: "fx-blank", suit: "spade", rank: 1 },
        targets: [],
      },
    });
    g._pump();
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p1"); // no turn yet: seat order from seat 0
    const handBefore = g.state.players[0]!.hand.length;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: "no" });
    expect(g.state.players[0]!.hand.length).toBe(handBefore); // declined = no-op
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p2"); // queue continues in seat order
  });

  it("deathrattle fires with the owner's zones intact; cleanup runs after", () => {
    const g = bareGame(
      ["p1", "p2", "p3"],
      ["fx-vanilla", "fx-martyr", "fx-vanilla"],
    );
    for (let i = 1; i <= 4; i++)
      g.state.draw.push({
        instanceId: i,
        defId: "fx-blank",
        suit: "spade",
        rank: i,
      });
    // the martyr holds a card: fx-legacy's gift is conditional on seeing it
    g.state.players[1]!.hand.push({
      instanceId: 99,
      defId: "fx-blank",
      suit: "heart",
      rank: 1,
    });
    g._push(new DamageFrame("p1", "p2", 3)); // martyr maxHp 3: lethal
    g._pump();
    expect(g.state.players[1]!.alive).toBe(false);
    expect(g.state.players[0]!.hand).toHaveLength(1); // parting gift
    expect(g.state.players[2]!.hand).toHaveLength(1);
    // cleanup still happened, after the seam
    expect(g.state.players[1]!.hand).toHaveLength(0);
    expect(g.state.discard.some((c) => c.instanceId === 99)).toBe(true);
  });
});
