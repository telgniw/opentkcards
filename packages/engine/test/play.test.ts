import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { CardPlayFrame } from "../src/play.js";
import { makeEffectContext } from "../src/ctx.js";
import { hashEvents, makeArtifact, replayArtifact } from "../src/replay.js";
import type { CardInstance, ContentModule, PlayerId } from "../src/index.js";
import { fixtures } from "./fixtures.js";
import { bareGame } from "./helpers.js";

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

describe("target enumeration order", () => {
  // "play" only: no draw/discard phases, so hands never grow and every seat
  // gets exactly one play-phase-action question per turn — passing pops
  // straight to the next seat, with no card played.
  const playOnlyMode: ContentModule = {
    id: "play-only",
    version: "0.0.0",
    cards: [],
    characters: [],
    modes: [
      {
        id: "play-only-mode",
        seats: { min: 2, max: 8 },
        setup: () => {},
        phases: [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
        onDeath: () => null,
      },
    ],
  };

  function newGame4(seed: number): Game {
    return Game.create({
      content: [fixtures, playOnlyMode],
      mode: "play-only-mode",
      players: ["p1", "p2", "p3", "p4"].map((id) => ({
        id,
        character: "fx-vanilla",
      })),
      seed,
    });
  }

  // pass every seat before `active`; valid only while nobody has played yet,
  // so each pass pops that seat's sole play-phase question and TurnDirector
  // advances straight to the next alive seat
  function advanceTo(g: Game, active: PlayerId): void {
    while (g.pending!.to !== active) {
      const pass = g.pending!.options.find((o) => o.id === "pass")!;
      g.submit({
        player: g.pending!.to,
        questionId: g.pending!.id,
        optionId: pass.id,
      });
    }
  }

  // find a seed where `seatId` still holds an fx-gift once it is their turn
  function gameAtSeatWithGift(seatId: PlayerId): Game {
    for (let seed = 1; seed < 500; seed++) {
      const g = newGame4(seed);
      advanceTo(g, seatId);
      if (g.viewFor(seatId).yourHand.some((c) => c.defId === "fx-gift"))
        return g;
    }
    throw new Error(`no seed under 500 gives ${seatId} an fx-gift on its turn`);
  }

  it("targets a targeted card clockwise from the current player, not absolute seat order", () => {
    // current = p3 (seat-2) in a 4-seat game: clockwise order is
    // seat-3, seat-0, seat-1 => p4, p1, p2 — NOT the absolute p1, p2, p4
    const g = gameAtSeatWithGift("p3");
    const giftCard = g
      .viewFor("p3")
      .yourHand.find((c) => c.defId === "fx-gift")!;
    const giftOpts = g.pending!.options.filter(
      (o) => o.action.type === "play-card" && o.action.card === giftCard.instanceId,
    );
    const targets = giftOpts.map(
      (o) => (o.action as { targets: PlayerId[] }).targets[0],
    );
    expect(targets).toEqual(["p4", "p1", "p2"]);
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
          kind: "basic",
          copies: [{ suit: "spade", rank: 1 }, { suit: "spade", rank: 2 }],
          targets: { count: 0 },
          playableWhen: (q, p) => q.usesThisPlayPhase(p, "loc-once") === 0,
          resolve: () => {},
        },
      ],
      characters: [{ id: "loc-vanilla", maxHp: 4, skills: [], faction: "loc-faction" }],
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

describe("on-card-targeted timing", () => {
  it("fires once after card-played, before the card's own resolve; carries player/card/targets", () => {
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-witness"]);
    const gift: CardInstance = { instanceId: 500, defId: "fx-gift", suit: "diamond", rank: 5 };
    g.state.players[0]!.hand.push(gift);
    // material for fx-gift's own resolve draw, so declining the on-card
    // -targeted offer still lets that later draw land and prove resolve ran
    g.state.draw.push({ instanceId: 999, defId: "fx-blank", suit: "club", rank: 2 });
    g._push(new CardPlayFrame("p1", 500, ["p2"]));
    g._pump();
    // fx-gift's own resolve (a draw to the target) has not landed yet: the
    // on-card-targeted skill-offer interrupts resolution first
    expect(g.state.players[1]!.hand).toHaveLength(0);
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p2");
    expect(g.pending?.context).toEqual({ card: gift, source: "p1", targets: ["p2"] });
    expect(g.eventLog.some((e) => e.t === "card-played" && e.card === 500)).toBe(true);
    g.submit({ player: "p2", questionId: g.pending!.id, optionId: "no" });
    // resolve has now run
    expect(g.state.players[1]!.hand).toHaveLength(1);
  });
});

describe("response lock (ctx.lockResponse / ctx.isResponseLocked)", () => {
  it("lockResponse throws when no card play is on the stack", () => {
    const g = bareGame(["p1", "p2"]);
    const ctx = makeEffectContext(g, "p1", "test");
    expect(() => ctx.lockResponse("p2")).toThrow(/no card play/);
  });

  it("isResponseLocked defaults to false when no card play is on the stack", () => {
    const g = bareGame(["p1", "p2"]);
    const ctx = makeEffectContext(g, "p1", "test");
    expect(ctx.isResponseLocked("p2")).toBe(false);
  });

  it("lockResponse marks the target on the CardPlayFrame currently on the stack; isResponseLocked reads it back", () => {
    const g = bareGame(["p1", "p2"]);
    const frame = new CardPlayFrame("p1", 1, ["p2"]);
    g._push(frame);
    const ctx = makeEffectContext(g, "p1", "test");
    expect(ctx.isResponseLocked("p2")).toBe(false);
    ctx.lockResponse("p2");
    expect(ctx.isResponseLocked("p2")).toBe(true);
    expect(frame.responseLocked.has("p2")).toBe(true);
  });
});

// T13: the retarget engine piece — see events.ts (play-retargeted),
// state.ts's applyEvent, and CardPlayFrame.retarget (play.ts) for the three
// pieces this exercises together. Base-set's attack-divert (the diverter)
// is the real content consumer; fx-divert (fixtures.ts) is a forced,
// minimal fixture that fires unconditionally so these tests need no
// question-answering to reach the retarget.
describe("retarget (ctx.retargetPlay / CardPlayFrame.retarget)", () => {
  it("retargetPlay throws when no card play is on the stack", () => {
    const g = bareGame(["p1", "p2"]);
    const ctx = makeEffectContext(g, "p1", "test");
    expect(() => ctx.retargetPlay(1, "p1", "p2")).toThrow(/no card play/);
  });

  it("throws when `card` does not match the play currently on the stack", () => {
    const g = bareGame(["p1", "p2"]);
    g._push(new CardPlayFrame("p1", 500, ["p2"]));
    const ctx = makeEffectContext(g, "p1", "test");
    expect(() => ctx.retargetPlay(999, "p2", "p1")).toThrow(
      /not the play currently on the stack/,
    );
  });

  it("throws when `from` is not a current target of the play", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g._push(new CardPlayFrame("p1", 500, ["p2"]));
    const ctx = makeEffectContext(g, "p1", "test");
    expect(() => ctx.retargetPlay(500, "p3", "p1")).toThrow(
      /not a current target/,
    );
  });

  it("emits play-retargeted, updates resolutionMeta/view, and the RESOLVE stage acts on the new target", () => {
    const g = bareGame(["p1", "p2", "p3"], ["fx-vanilla", "fx-diverted", "fx-vanilla"]);
    const gift: CardInstance = { instanceId: 500, defId: "fx-gift", suit: "diamond", rank: 5 };
    g.state.players[0]!.hand.push(gift);
    // material for fx-gift's own resolve draw (whoever ends up the target)
    g.state.draw.push({ instanceId: 999, defId: "fx-blank", suit: "club", rank: 2 });
    g._push(new CardPlayFrame("p1", 500, ["p2"]));
    g._pump();
    // fx-diverted's fx-divert (forced) already retargeted p2 -> p3, with no
    // question asked along the way
    expect(g.eventLog).toContainEqual({
      t: "play-retargeted",
      card: 500,
      from: "p2",
      to: "p3",
    });
    expect(g.state.resolutionMeta[500]).toBeUndefined(); // already resolved and discarded
    expect(g.state.discard.some((c) => c.instanceId === 500)).toBe(true);
    // resolve stage: fx-gift's resolve reads its targets param and draws to
    // targets[0] — proving the frame passed the UPDATED targets into
    // def.resolve, not the original ["p2"]
    expect(g.state.players[1]!.hand).toHaveLength(0); // p2: never received the draw
    expect(g.state.players[2]!.hand).toHaveLength(1); // p3: the redirected draw landed
  });

  it("resolutionMeta/view show the new target WHILE the play is still mid-resolution", () => {
    // fx-shield is response-only (playableWhen: false) so it never resolves
    // on its own; here it stands in purely as a target-carrying card whose
    // resolve never runs, so the retargeted state is observable before
    // anything moves the card out of resolution. Its own kind ("basic") and
    // zero-target shape are irrelevant — CardPlayFrame is driven directly.
    const g = bareGame(["p1", "p2", "p3"], ["fx-vanilla", "fx-diverted", "fx-vanilla"]);
    const zap: CardInstance = { instanceId: 501, defId: "fx-zap", suit: "spade", rank: 5 };
    g.state.players[0]!.hand.push(zap);
    g._push(new CardPlayFrame("p1", 501, ["p2"]));
    g._pump();
    // fx-zap's own resolve opens a response window (fx-shield) for the
    // target — now p3, since fx-divert retargeted before resolve ran
    expect(g.pending?.kind).toBe("response-window");
    expect(g.pending?.to).toBe("p3");
    expect(g.state.resolutionMeta[501]).toEqual({ playedBy: "p1", targets: ["p3"] });
    expect(g.viewFor("p1").resolution).toEqual([
      { card: zap, playedBy: "p1", targets: ["p3"] },
    ]);
  });

  it("replay determinism holds across a retarget", () => {
    const baseConfig = {
      content: [fixtures],
      mode: "fx-mode",
      players: [
        { id: "p1", character: "fx-vanilla" },
        { id: "p2", character: "fx-diverted" },
        { id: "p3", character: "fx-vanilla" },
      ],
    };
    let seed = 1;
    let game = Game.create({ ...baseConfig, seed });
    while (
      !game.viewFor("p1").yourHand.some((c) => c.defId === "fx-gift") &&
      seed < 500
    ) {
      seed++;
      game = Game.create({ ...baseConfig, seed });
    }
    if (seed >= 500) throw new Error("no seed under 500 gives p1 an fx-gift");
    const giftCard = game
      .viewFor("p1")
      .yourHand.find((c) => c.defId === "fx-gift")!;
    const opt = game.pending!.options.find(
      (o) =>
        o.action.type === "play-card" &&
        o.action.card === giftCard.instanceId &&
        o.action.targets[0] === "p2",
    )!;
    const cmd = { player: "p1", questionId: game.pending!.id, optionId: opt.id };
    const r = game.submit(cmd);
    if (!r.ok) throw new Error(`play command rejected: ${JSON.stringify(r)}`);
    expect(
      game.eventLog.some(
        (e) => e.t === "play-retargeted" && e.from === "p2" && e.to === "p3",
      ),
    ).toBe(true);
    const config = { ...baseConfig, seed };
    const artifact = makeArtifact(config, [cmd]);
    const replayed = replayArtifact(artifact, [fixtures]);
    expect(hashEvents(replayed)).toBe(hashEvents([...game.eventLog]));
  });
});
