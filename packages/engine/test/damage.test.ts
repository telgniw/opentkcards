import { describe, expect, it } from "vitest";
import { DamageFrame } from "../src/damage.js";
import { bareGame } from "./helpers.js";

describe("damage pipeline", () => {
  it("applies damage and emits damage-applied + hp-changed", () => {
    const g = bareGame(["p1", "p2"]);
    g._push(new DamageFrame("p1", "p2", 2));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(2);
    const dmg = g.eventLog.find((e) => e.t === "damage-applied");
    expect(dmg).toMatchObject({ source: "p1", target: "p2", amount: 2 });
  });

  it("lethal damage kills, reveals role, discards hand, ends 2p game", () => {
    const g = bareGame(["p1", "p2"]);
    g.state.players[1]!.hand.push({
      instanceId: 1,
      defId: "fx-blank",
      suit: "spade",
      rank: 1,
    });
    g._push(new DamageFrame("p1", "p2", 4));
    g._pump();
    const p2 = g.state.players[1]!;
    expect(p2.alive).toBe(false);
    expect(p2.role?.revealed).toBe(true);
    expect(p2.hand).toHaveLength(0);
    expect(g.state.discard).toHaveLength(1); // dead player's card discarded
    expect(g.finished).toBe(true);
    expect(g.winners).toEqual(["p1"]);
    expect(g.pending).toBeNull();
    expect(
      g.eventLog.find((e) => e.t === "player-died"),
    ).toMatchObject({ player: "p2", role: "fx-agent" });
  });

  it("a death that leaves two alive does not end the game", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g.state.players[1]!.hp = 1;
    g._push(new DamageFrame("p1", "p2", 1));
    g._pump();
    expect(g.state.players[1]!.alive).toBe(false);
    expect(g.finished).toBe(false); // fx-mode ends at one survivor
  });

  it("zero-amount damage is a no-op that still completes", () => {
    const g = bareGame(["p1", "p2"]);
    g._push(new DamageFrame("p1", "p2", 0));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(4);
    expect(g.eventLog.some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("damage to an already-dead target is a no-op", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g.state.players[2]!.alive = false;
    g._push(new DamageFrame("p1", "p3", 2));
    g._pump();
    expect(g.state.players[2]!.hp).toBe(4);
    expect(g.eventLog.some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("stacked lethal frames end the game exactly once", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g._push(new DamageFrame("p1", "p3", 4));
    g._push(new DamageFrame("p1", "p2", 4)); // top of stack resolves first
    g._pump();
    expect(g.finished).toBe(true);
    expect(g.eventLog.filter((e) => e.t === "game-ended")).toHaveLength(1);
  });
});
