import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import type { ContentModule } from "../src/index.js";
import { fixtures } from "./fixtures.js";

function newGame(seed: number) {
  return Game.create({
    content: [fixtures],
    mode: "fx-mode",
    players: ["p1", "p2", "p3"].map((id) => ({ id, character: "fx-vanilla" })),
    seed,
  });
}

// find a seed where p1's opening hand contains the wanted card
function gameWhereP1Holds(defId: string): Game {
  for (let seed = 1; seed < 200; seed++) {
    const g = newGame(seed);
    if (g.viewFor("p1").yourHand.some((c) => c.defId === defId)) return g;
  }
  throw new Error(`no seed under 200 gives p1 a ${defId}`);
}

function playOptionFor(g: Game, defId: string) {
  return g.pending!.options.find(
    (o) =>
      o.action.type === "play-card" &&
      g
        .viewFor("p1")
        .yourHand.find(
          (c) => o.action.type === "play-card" && c.instanceId === o.action.card,
        )?.defId === defId,
  );
}

describe("card play", () => {
  it("enumerates playable cards plus pass, never unplayable filler", () => {
    const g = newGame(1);
    const kinds = g.pending!.options.map((o) => o.action.type);
    expect(kinds).toContain("pass");
    for (const o of g.pending!.options)
      if (o.action.type === "play-card") {
        const card = g
          .viewFor("p1")
          .yourHand.find(
            (c) =>
              o.action.type === "play-card" && c.instanceId === o.action.card,
          )!;
        expect(card.defId).not.toBe("fx-blank");
      }
  });

  it("fx-draw2 draws two and it is still your play phase", () => {
    const g = gameWhereP1Holds("fx-draw2");
    const before = g.viewFor("p1").yourHand.length;
    const opt = playOptionFor(g, "fx-draw2")!;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: opt.id });
    // played card leaves hand (-1), two drawn (+2)
    expect(g.viewFor("p1").yourHand.length).toBe(before + 1);
    expect(g.pending?.kind).toBe("play-phase-action");
    expect(g.pending?.to).toBe("p1");
    expect(g.eventLog.some((e) => e.t === "card-played")).toBe(true);
  });

  it("group draw affects every alive player and turn skeleton is untouched", () => {
    const g = gameWhereP1Holds("fx-groupdraw");
    const handsBefore = ["p1", "p2", "p3"].map(
      (p) => g.viewFor(p).yourHand.length,
    );
    const opt = playOptionFor(g, "fx-groupdraw")!;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: opt.id });
    const handsAfter = ["p1", "p2", "p3"].map(
      (p) => g.viewFor(p).yourHand.length,
    );
    expect(handsAfter[0]).toBe(handsBefore[0]!); // -1 played, +1 drawn
    expect(handsAfter[1]).toBe(handsBefore[1]! + 1);
    expect(handsAfter[2]).toBe(handsBefore[2]! + 1);
    expect(g.state.turn).toEqual({
      active: "p1",
      phase: "play",
      playPhaseUses: { "fx-groupdraw": 1 },
      playPhasePlays: { "fx-groupdraw": 1 },
    });
    expect(g.pending?.to).toBe("p1");
  });

  it("played card ends in the discard pile", () => {
    const g = gameWhereP1Holds("fx-draw2");
    const opt = playOptionFor(g, "fx-draw2")!;
    const cardId = (opt.action as { card: number }).card;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: opt.id });
    expect(g.state.discard.some((c) => c.instanceId === cardId)).toBe(true);
    expect(g.state.resolution).toHaveLength(0);
  });

  it("single-target cards enumerate one option per candidate and thread the target", () => {
    const g = gameWhereP1Holds("fx-gift");
    const opts = g.pending!.options.filter(
      (o) =>
        o.action.type === "play-card" &&
        g.viewFor("p1").yourHand.find(
          (c) => o.action.type === "play-card" && c.instanceId === o.action.card,
        )?.defId === "fx-gift",
    );
    const targets = opts
      .map((o) => (o.action as { targets: string[] }).targets[0])
      .sort();
    expect(targets).toEqual(["p2", "p3"]);
    const opt = opts.find(
      (o) => (o.action as { targets: string[] }).targets[0] === "p3",
    )!;
    const before = g.viewFor("p3").yourHand.length;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: opt.id });
    expect(g.viewFor("p3").yourHand.length).toBe(before + 1);
  });

  it("two copies of the same card give two distinct options", () => {
    for (let seed = 1; seed < 500; seed++) {
      const g = newGame(seed);
      const draw2Ids = g
        .viewFor("p1")
        .yourHand.filter((c) => c.defId === "fx-draw2")
        .map((c) => c.instanceId);
      if (draw2Ids.length < 2) continue;
      const optIds = g.pending!.options
        .filter(
          (o) => o.action.type === "play-card" && draw2Ids.includes(o.action.card),
        )
        .map((o) => o.id);
      expect(optIds).toHaveLength(2);
      expect(new Set(optIds).size).toBe(2);
      return;
    }
    throw new Error("no seed under 500 gives p1 both fx-draw2 copies");
  });
});

describe("RulesQuery gating", () => {
  it("playableWhen sees play-phase uses and hides a second use", () => {
    const local: ContentModule = {
      id: "loc",
      version: "0.0.0",
      cards: [
        {
          id: "loc-once",
          type: "basic",
          copies: [{ suit: "spade", rank: 1 }, { suit: "spade", rank: 2 }],
          targets: { count: 0 },
          playableWhen: (q, p) => q.usesThisPlayPhase(p, "loc-once") === 0,
          resolve: () => {},
        },
      ],
      characters: [{ id: "loc-vanilla", maxHp: 4, skills: [] }],
      modes: [
        {
          id: "loc-mode",
          seats: { min: 2, max: 2 },
          setup: () => {},
          phases: [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
          onDeath: () => null,
        },
      ],
    };
    const g = Game.create({
      content: [local],
      mode: "loc-mode",
      players: [
        { id: "a", character: "loc-vanilla" },
        { id: "b", character: "loc-vanilla" },
      ],
      seed: 7,
      startingHandSize: 2,
    });
    const q1 = g.pending!;
    const play = q1.options.find((o) => o.id.startsWith("play:"))!;
    g.submit({ player: "a", questionId: q1.id, optionId: play.id });
    const q2 = g.pending!;
    expect(q2.options.some((o) => o.id.startsWith("play:"))).toBe(false);
  });
});
