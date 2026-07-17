import { describe, expect, it } from "vitest";
import type { CardInstance } from "../src/events.js";
import {
  applyEvent,
  checkInvariants,
  initialState,
  type GameState,
} from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { Game } from "../src/game.js";
import { buildRegistry } from "../src/content.js";
import { makeRulesQuery } from "../src/query.js";
import { makeEffectContext } from "../src/ctx.js";

function card(id: number): CardInstance {
  return { instanceId: id, defId: "fx-blank", suit: "spade", rank: 1 };
}

function twoPlayerState(): GameState {
  return initialState({
    players: [
      { id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
      { id: "p2", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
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

// T13: the retarget engine piece's state-truth half — resolutionMeta.
describe("play-retargeted", () => {
  function stateWithPlayedCard(): GameState {
    const s = twoPlayerState();
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "draw" }, to: { zone: "hand", owner: "p1" }, reason: "draw" });
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "hand", owner: "p1" }, to: { zone: "resolution" }, reason: "play" });
    applyEvent(s, { t: "card-played", player: "p1", card: 1, defId: "fx-blank", targets: ["p2"] });
    return s;
  }

  it("replaces `from` with `to` in the card's resolutionMeta targets", () => {
    const s = stateWithPlayedCard();
    applyEvent(s, { t: "play-retargeted", card: 1, from: "p2", to: "p1" });
    expect(s.resolutionMeta[1]).toEqual({ playedBy: "p1", targets: ["p1"] });
  });

  it("throws when the card has no resolution attribution", () => {
    const s = twoPlayerState();
    expect(() =>
      applyEvent(s, { t: "play-retargeted", card: 1, from: "p2", to: "p1" }),
    ).toThrow(/no resolution attribution/);
  });

  it("throws when `from` is not a current target of the card", () => {
    const s = stateWithPlayedCard();
    expect(() =>
      applyEvent(s, { t: "play-retargeted", card: 1, from: "p1", to: "p2" }),
    ).toThrow(/not a current target/);
  });
});

describe("play-phase counters", () => {
  it("counts active player's uses and response plays during the play phase, resets on turn-started", () => {
    const s = initialState({
      players: [
        { id: "a", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
        { id: "b", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
      ],
      draw: [],
      rng: seedRng(1),
    });
    const c1 = { instanceId: 1, defId: "fx-zap", suit: "spade", rank: 5 } as const;
    const c2 = { instanceId: 2, defId: "fx-zap", suit: "spade", rank: 6 } as const;
    s.players[0]!.hand.push({ ...c1 }, { ...c2 });
    applyEvent(s, { t: "turn-started", player: "a" });
    applyEvent(s, { t: "phase-started", player: "a", phase: "play" });
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "hand", owner: "a" }, to: { zone: "resolution" }, reason: "play" });
    applyEvent(s, { t: "card-played", player: "a", card: 1, defId: "fx-zap", targets: ["b"] });
    expect(s.turn!.playPhaseUses["fx-zap"]).toBe(1);
    expect(s.turn!.playPhasePlays["fx-zap"]).toBe(1);
    applyEvent(s, { t: "cards-moved", cards: [2], from: { zone: "hand", owner: "a" }, to: { zone: "discard" }, reason: "response" });
    expect(s.turn!.playPhaseUses["fx-zap"]).toBe(1);
    expect(s.turn!.playPhasePlays["fx-zap"]).toBe(2);
    applyEvent(s, { t: "phase-started", player: "a", phase: "discard" });
    expect(s.turn!.playPhasePlays["fx-zap"]).toBe(2);
    applyEvent(s, { t: "turn-started", player: "b" });
    expect(s.turn!.playPhasePlays["fx-zap"]).toBeUndefined();
  });

  // a is active in the play phase; each zap starts in the stated zone
  function abPlayPhase(): GameState {
    const s = initialState({
      players: [
        { id: "a", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
        { id: "b", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
      ],
      draw: [],
      rng: seedRng(1),
    });
    s.players[0]!.hand.push({ instanceId: 1, defId: "fx-zap", suit: "spade", rank: 5 });
    s.players[1]!.hand.push({ instanceId: 2, defId: "fx-zap", suit: "spade", rank: 6 });
    s.resolution.push({ instanceId: 3, defId: "fx-zap", suit: "spade", rank: 7 });
    applyEvent(s, { t: "turn-started", player: "a" });
    applyEvent(s, { t: "phase-started", player: "a", phase: "play" });
    return s;
  }

  it("response play from a non-active player's hand does not count", () => {
    const s = abPlayPhase();
    applyEvent(s, { t: "cards-moved", cards: [2], from: { zone: "hand", owner: "b" }, to: { zone: "discard" }, reason: "response" });
    expect(s.turn!.playPhasePlays["fx-zap"]).toBeUndefined();
  });

  it("response play outside the play phase does not count", () => {
    const s = abPlayPhase();
    applyEvent(s, { t: "phase-started", player: "a", phase: "discard" });
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "hand", owner: "a" }, to: { zone: "discard" }, reason: "response" });
    expect(s.turn!.playPhasePlays["fx-zap"]).toBeUndefined();
  });

  it("response-reason move from a non-hand zone does not count", () => {
    const s = abPlayPhase();
    applyEvent(s, { t: "cards-moved", cards: [3], from: { zone: "resolution" }, to: { zone: "discard" }, reason: "response" });
    expect(s.turn!.playPhasePlays["fx-zap"]).toBeUndefined();
  });

  it("RulesQuery counters report uses/plays for the active player, zero otherwise", () => {
    const s = abPlayPhase();
    s.players[0]!.hand.push({ instanceId: 4, defId: "fx-zap", suit: "spade", rank: 8 });
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "hand", owner: "a" }, to: { zone: "resolution" }, reason: "play" });
    applyEvent(s, { t: "card-played", player: "a", card: 1, defId: "fx-zap", targets: ["b"] });
    applyEvent(s, { t: "cards-moved", cards: [4], from: { zone: "hand", owner: "a" }, to: { zone: "discard" }, reason: "response" });
    const q = makeRulesQuery(Game.forTest(s, buildRegistry([])));
    expect(q.usesThisPlayPhase("a", "fx-zap")).toBe(1);
    expect(q.playsThisPlayPhase("a", "fx-zap")).toBe(2);
    expect(q.usesThisPlayPhase("b", "fx-zap")).toBe(0);
    expect(q.playsThisPlayPhase("b", "fx-zap")).toBe(0);
  });

  // T2 review rider: characterOf/factionOf had no direct facade assertion
  // anywhere — only exercised incidentally through gameplay. Pin both read
  // surfaces (RulesQuery and EffectContext) directly, since readers.ts
  // composes the same StateReaders implementation into each.
  it("RulesQuery and EffectContext both read characterOf/factionOf through the shared readers", () => {
    const s = abPlayPhase();
    const g = Game.forTest(s, buildRegistry([]));
    const q = makeRulesQuery(g);
    expect(q.characterOf("a")).toBe("fx-vanilla");
    expect(q.factionOf("a")).toBe("fx-north");
    const ctx = makeEffectContext(g, "a", "test");
    expect(ctx.characterOf("a")).toBe("fx-vanilla");
    expect(ctx.factionOf("a")).toBe("fx-north");
  });

  // roleOf is deliberately absent from RulesQuery (readers.ts/query.ts): a
  // target/playable filter keyed on a hidden role could leak it through
  // which options turn out legal. Pin the RUNTIME object, not just the TS
  // surface — a blanket spread of stateReaders would carry the property
  // even though the interface omits it.
  it("RulesQuery has no roleOf at runtime", () => {
    const q = makeRulesQuery(Game.forTest(abPlayPhase(), buildRegistry([])));
    expect("roleOf" in q).toBe(false);
  });
});
