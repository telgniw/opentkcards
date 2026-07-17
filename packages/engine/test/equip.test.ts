import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import type { ContentModule } from "../src/content.js";
import type { Suit } from "../src/events.js";
import { makeEffectContext } from "../src/ctx.js";
import { bareGame } from "./helpers.js";

// Local module (not fixtures.ts) so the fx deck composition stays stable.
const local: ContentModule = {
  id: "loc-equip",
  version: "0.0.0",
  cards: [
    { id: "loc-sword", type: "equipment", slot: "weapon", copies: [{ suit: "spade", rank: 6 }], targets: { count: 0 }, resolve: (ctx, _t, card) => ctx.equip(card), modifiers: { attackRange: 2 } },
    { id: "loc-lance", type: "equipment", slot: "weapon", copies: [{ suit: "spade", rank: 7 }], targets: { count: 0 }, resolve: (ctx, _t, card) => ctx.equip(card), modifiers: { attackRange: 3 } },
    { id: "loc-saddle", type: "equipment", slot: "mount-defense", copies: [{ suit: "club", rank: 8 }], targets: { count: 0 }, resolve: (ctx, _t, card) => ctx.equip(card), modifiers: { distanceFromOthers: 1 } },
    { id: "loc-mend", type: "basic", copies: [{ suit: "heart", rank: 3 }], targets: { count: 0 }, playableWhen: (q, p) => q.hpOf(p) < q.maxHpOf(p), resolve: (ctx) => ctx.heal(ctx.self, 1) },
    { id: "loc-grab", type: "basic", copies: [{ suit: "club", rank: 3 }], targets: { count: 1 }, resolve: (ctx, targets) => { const c = ctx.randomHandCard(targets[0]!); if (c) ctx.moveCards([c.instanceId], { zone: "hand", owner: targets[0]! }, { zone: "hand", owner: ctx.self }, "steal"); } },
    { id: "loc-pad", type: "basic", copies: Array.from({ length: 8 }, (_, i) => ({ suit: "diamond" as const, rank: i + 2 })), targets: { count: 0 }, playableWhen: () => false, resolve: () => {} },
  ],
  characters: [{ id: "loc-vanilla", maxHp: 4, skills: [], faction: "loc-faction" }],
  modes: [{
    id: "loc-mode", seats: { min: 2, max: 2 }, setup: () => {},
    phases: [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
    onDeath: () => null,
  }],
};

function findPlay(g: Game, defId: string) {
  const q = g.pending!;
  const opt = q.options.find((o) => o.id.startsWith("play:") && o.label === `card.${defId}`);
  if (!opt) throw new Error(`no play option for ${defId}`);
  return { q, opt };
}

function create(seed: number) {
  return Game.create({
    content: [local], mode: "loc-mode",
    players: [{ id: "a", character: "loc-vanilla" }, { id: "b", character: "loc-vanilla" }],
    seed, startingHandSize: 6,
  });
}

// find a seed whose opening position satisfies the predicate; the first
// question always goes to seat 0 ("a"), so pending is a's play-phase ask
function findSeed(pred: (g: Game) => boolean): { g: Game; seed: number } {
  for (let seed = 1; seed < 300; seed++) {
    const cand = create(seed);
    if (pred(cand)) return { g: cand, seed };
  }
  throw new Error("no seed under 300 satisfies the predicate");
}

describe("ctx.equip", () => {
  it("places equipment in the slot and discards the replaced piece", () => {
    const { g } = findSeed((cand) => {
      const hand = cand.viewFor("a").yourHand.map((c) => c.defId);
      return hand.includes("loc-sword") && hand.includes("loc-lance");
    });
    const { q, opt } = findPlay(g, "loc-sword");
    g.submit({ player: "a", questionId: q.id, optionId: opt.id });
    expect(g.state.players[0]!.equipment.map((c) => c.defId)).toEqual(["loc-sword"]);
    const { q: q2, opt: opt2 } = findPlay(g, "loc-lance");
    g.submit({ player: "a", questionId: q2.id, optionId: opt2.id });
    expect(g.state.players[0]!.equipment.map((c) => c.defId)).toEqual(["loc-lance"]);
    expect(g.state.discard.some((c) => c.defId === "loc-sword")).toBe(true);
  });

  it("keeps different slots independent: a weapon does not displace a mount", () => {
    const { g } = findSeed((cand) => {
      const hand = cand.viewFor("a").yourHand.map((c) => c.defId);
      return hand.includes("loc-sword") && hand.includes("loc-saddle");
    });
    const { q, opt } = findPlay(g, "loc-sword");
    g.submit({ player: "a", questionId: q.id, optionId: opt.id });
    const { q: q2, opt: opt2 } = findPlay(g, "loc-saddle");
    g.submit({ player: "a", questionId: q2.id, optionId: opt2.id });
    expect(g.state.players[0]!.equipment.map((c) => c.defId).sort())
      .toEqual(["loc-saddle", "loc-sword"]);
    expect(g.state.discard.some((c) => c.defId === "loc-sword")).toBe(false);
  });

  it("pre-guard: throws before any mutation when the card is not in resolution", () => {
    const g = bareGame(["a", "b"]);
    const mk = (instanceId: number) =>
      ({ instanceId, defId: "fx-longarm", suit: "spade" as Suit, rank: 6 });
    const occupant = mk(900);
    const stray = mk(901); // in hand, not in resolution
    g.state.players[0]!.equipment.push(occupant);
    g.state.players[0]!.hand.push(stray);
    const ctx = makeEffectContext(g, "a", "fx-longarm");
    expect(() => ctx.equip(stray)).toThrow(/not in resolution/);
    // atomicity: the slot occupant was NOT discarded by the failed equip
    expect(g.state.players[0]!.equipment.map((c) => c.instanceId)).toEqual([900]);
    expect(g.state.discard).toEqual([]);
    expect(g.eventLog).toEqual([]);
  });
});

describe("ctx.heal", () => {
  it("is gated by playableWhen at full hp (loc-mend not offered)", () => {
    const g = create(1);
    expect(g.pending!.to).toBe("a");
    expect(g.pending!.options.some((o) => o.label === "card.loc-mend")).toBe(false);
  });

  it("clamps at maxHp and stops offering the heal once full again", () => {
    // the first play-phase question is always asked at full hp, so loc-mend
    // is never in it (see the test above). Wound the player first, then play
    // a neutral spacer card: the *next* ask re-enumerates against the
    // wounded state and will offer loc-mend.
    let spacerId = "";
    const { g } = findSeed((cand) => {
      const hand = cand.viewFor("a").yourHand.map((c) => c.defId);
      if (!hand.includes("loc-mend")) return false;
      const eq = cand.pending!.options.find(
        (o) => o.label === "card.loc-sword" || o.label === "card.loc-lance",
      );
      if (!eq) return false;
      spacerId = eq.id;
      return true;
    });
    // test scaffolding: wound the player so the heal has somewhere to go
    g.state.players[0]!.hp = 3;
    g.submit({ player: "a", questionId: g.pending!.id, optionId: spacerId });
    const mendOpt = g.pending!.options.find((o) => o.label === "card.loc-mend");
    expect(mendOpt).toBeDefined();
    g.submit({ player: "a", questionId: g.pending!.id, optionId: mendOpt!.id });
    expect(g.state.players[0]!.hp).toBe(4);
    expect(g.pending!.to).toBe("a");
    expect(g.pending!.options.some((o) => o.label === "card.loc-mend")).toBe(false);
  });
});

describe("ctx.randomHandCard", () => {
  it("draws deterministically from state.rng and the steal moves a card", () => {
    const { seed } = findSeed((cand) =>
      cand.pending!.options.some((o) => o.label === "card.loc-grab"),
    );
    const g1 = create(seed);
    const g2 = create(seed);
    for (const g of [g1, g2]) {
      expect(g.pending!.to).toBe("a");
      const found = g.pending!.options.find((o) => o.label === "card.loc-grab");
      expect(found).toBeDefined();
      const before = g.state.players[1]!.hand.map((c) => c.instanceId);
      g.submit({ player: "a", questionId: g.pending!.id, optionId: found!.id });
      const after = g.state.players[1]!.hand.map((c) => c.instanceId);
      // the steal actually moved a card: target shrank by 1, stealer holds it
      expect(after.length).toBe(before.length - 1);
      const stolen = before.filter((id) => !after.includes(id));
      expect(stolen).toHaveLength(1);
      expect(g.state.players[0]!.hand.some((c) => c.instanceId === stolen[0]))
        .toBe(true);
    }
    expect(g1.state.players[0]!.hand.map((c) => c.instanceId))
      .toEqual(g2.state.players[0]!.hand.map((c) => c.instanceId));
  });
});
