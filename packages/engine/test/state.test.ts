import { describe, expect, it } from "vitest";
import type { CardInstance } from "../src/events.js";
import {
  applyEvent,
  checkInvariants,
  initialState,
  type GameState,
} from "../src/state.js";
import { seedRng } from "../src/rng.js";

function card(id: number): CardInstance {
  return { instanceId: id, defId: "fx-blank", suit: "spade", rank: 1 };
}

function twoPlayerState(): GameState {
  return initialState({
    players: [
      { id: "p1", character: { id: "fx-vanilla", maxHp: 4 } },
      { id: "p2", character: { id: "fx-vanilla", maxHp: 4 } },
    ],
    draw: [card(1), card(2), card(3)],
    rng: seedRng(1),
  });
}

describe("state/apply", () => {
  it("cards-moved moves instances between zones", () => {
    const s = twoPlayerState();
    applyEvent(s, {
      t: "cards-moved",
      cards: [1, 2],
      from: { zone: "draw" },
      to: { zone: "hand", owner: "p1" },
      reason: "draw",
    });
    expect(s.draw.map((c) => c.instanceId)).toEqual([3]);
    expect(s.players[0]!.hand.map((c) => c.instanceId)).toEqual([1, 2]);
  });

  it("hp-changed clamps to [0, maxHp] and records hp", () => {
    const s = twoPlayerState();
    applyEvent(s, { t: "hp-changed", player: "p2", delta: -2, hp: 2 });
    expect(s.players[1]!.hp).toBe(2);
  });

  it("player-died marks dead and reveals role", () => {
    const s = twoPlayerState();
    s.players[1]!.role = { id: "fx-agent", revealed: false };
    applyEvent(s, { t: "player-died", player: "p2", role: "fx-agent" });
    expect(s.players[1]!.alive).toBe(false);
    expect(s.players[1]!.role).toEqual({ id: "fx-agent", revealed: true });
  });

  it("invariant check catches duplicated cards", () => {
    const s = twoPlayerState();
    s.players[0]!.hand.push(card(1)); // 1 exists in draw AND hand now
    expect(() => checkInvariants(s)).toThrow(/duplicate|conservation/i);
  });

  it("invariant check catches lost cards", () => {
    const s = twoPlayerState();
    const expected = new Set([1, 2, 3]);
    s.draw.pop();
    expect(() => checkInvariants(s, expected)).toThrow(/missing|conservation/i);
  });

  it("cards-moved throws and leaves state untouched on absent card", () => {
    const s = twoPlayerState();
    expect(() =>
      applyEvent(s, {
        t: "cards-moved",
        cards: [1, 99], // 1 is present: proves pre-validation, not just throw
        from: { zone: "draw" },
        to: { zone: "discard" },
        reason: "test",
      }),
    ).toThrow(/not in source zone/);
    expect(s.draw).toHaveLength(3);
    expect(s.discard).toHaveLength(0);
  });

  it("hp-changed clamps overkill to 0", () => {
    const s = twoPlayerState();
    applyEvent(s, { t: "hp-changed", player: "p2", delta: -10, hp: 0 });
    expect(s.players[1]!.hp).toBe(0);
  });

  it("hp-changed throws when the event hp field is inconsistent", () => {
    const s = twoPlayerState();
    expect(() =>
      applyEvent(s, { t: "hp-changed", player: "p2", delta: -1, hp: 99 }),
    ).toThrow(/inconsistent/);
  });
});
