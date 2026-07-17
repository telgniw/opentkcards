import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import type { ContentModule } from "../src/content.js";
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

// shared by the on-phase-start tests: loc-idler carries a forced skill that
// skips its owner's own discard phase; loc-hesitant carries the optional
// variant (offered, not forced); loc-vanilla carries no skills, so seating
// it instead is the control case (phases run their body normally).
const phaseSkipContent: ContentModule = {
  id: "loc-skip",
  version: "0.0.0",
  cards: [
    {
      id: "loc-pad2",
      type: "basic",
      copies: Array.from({ length: 8 }, (_, i) => ({
        suit: "spade" as const,
        rank: i + 2,
      })),
      targets: { count: 0 },
      playableWhen: () => false,
      resolve: () => {},
    },
  ],
  skills: [
    {
      id: "loc-lazy",
      triggers: [
        {
          at: "on-phase-start",
          forced: true,
          when: (ctx) => ctx.phase?.id === "discard" && ctx.phase.player === ctx.owner,
          effect: (ctx) => {
            ctx.phase!.skipped = true;
          },
        },
      ],
    },
    {
      id: "loc-lazy-opt", // optional variant: the owner is OFFERED the skip
      triggers: [
        {
          at: "on-phase-start",
          forced: false,
          when: (ctx) => ctx.phase?.id === "discard" && ctx.phase.player === ctx.owner,
          effect: (ctx) => {
            ctx.phase!.skipped = true;
          },
        },
      ],
    },
  ],
  characters: [
    { id: "loc-idler", maxHp: 1, skills: ["loc-lazy"], faction: "loc-faction" },
    { id: "loc-hesitant", maxHp: 1, skills: ["loc-lazy-opt"], faction: "loc-faction" },
    { id: "loc-vanilla", maxHp: 4, skills: [], faction: "loc-faction" },
  ],
  modes: [
    {
      id: "loc-mode",
      seats: { min: 2, max: 2 },
      setup: () => {},
      phases: [
        { id: "draw", run: (ctx, p) => ctx.draw(p, 2) },
        { id: "play", run: (ctx, p) => ctx.playLoop(p) },
        { id: "discard", run: (ctx, p) => ctx.enforceHandLimit(p, ctx.hpOf(p)) },
      ],
      onDeath: () => null,
    },
  ],
};

describe("on-phase-start and phase skip", () => {
  it("a trigger can skip the upcoming phase; start and end events still pair", () => {
    const g = Game.create({
      content: [phaseSkipContent],
      mode: "loc-mode",
      players: [
        { id: "a", character: "loc-idler" },
        { id: "b", character: "loc-vanilla" },
      ],
      seed: 5,
      startingHandSize: 3,
    });
    // a: maxHp 1, hand 3+2=5 after draw. Drive a's play phase to a pass,
    // then WITHOUT the skip, discard-to-limit would have to ask a.
    const q = g.pending!;
    g.submit({ player: "a", questionId: q.id, optionId: "pass" });
    const askedA = g.eventLog.filter(
      (e) =>
        e.t === "question-asked" &&
        e.question.kind === "discard-to-limit" &&
        e.question.to === "a",
    );
    expect(askedA).toHaveLength(0);
    const started = g.eventLog
      .filter((e) => e.t === "phase-started" && e.player === "a")
      .map((e) => (e as { phase: string }).phase);
    expect(started).toContain("discard"); // skip still records the pair
    const ended = g.eventLog
      .filter((e) => e.t === "phase-ended" && e.player === "a")
      .map((e) => (e as { phase: string }).phase);
    expect(ended).toContain("discard");
  });

  it("without a skip, phases run their body", () => {
    // same module but seat a as loc-vanilla too (no skill): after a passes
    // play, discard-to-limit MUST ask a (hand 5, limit 4). Confirms the new
    // trigger firing changes nothing when no skill reacts.
    const g = Game.create({
      content: [phaseSkipContent],
      mode: "loc-mode",
      players: [
        { id: "a", character: "loc-vanilla" },
        { id: "b", character: "loc-vanilla" },
      ],
      seed: 5,
      startingHandSize: 3,
    });
    const q = g.pending!;
    expect(q.kind).toBe("play-phase-action");
    g.submit({ player: "a", questionId: q.id, optionId: "pass" });
    const dq = g.pending!;
    expect(dq.kind).toBe("discard-to-limit");
    expect(dq.to).toBe("a");
    g.submit({ player: "a", questionId: dq.id, optionId: dq.options[0]!.id });
    const ended = g.eventLog
      .filter((e) => e.t === "phase-ended" && e.player === "a")
      .map((e) => (e as { phase: string }).phase);
    expect(ended).toContain("discard");
  });

  // drives a (loc-hesitant, maxHp 1, hand 5 after draw) through its
  // play-phase pass so the discard phase announces and the optional skip
  // (loc-lazy-opt) is offered
  function driveToOffer() {
    const g = Game.create({
      content: [phaseSkipContent],
      mode: "loc-mode",
      players: [
        { id: "a", character: "loc-hesitant" },
        { id: "b", character: "loc-vanilla" },
      ],
      seed: 5,
      startingHandSize: 3,
    });
    const q = g.pending!;
    g.submit({ player: "a", questionId: q.id, optionId: "pass" });
    return g;
  }

  it("an optional skill is offered after phase-started, before any body question; yes skips the body", () => {
    const g = driveToOffer();
    // the FIRST question after discard's phase-started is the offer to the
    // owner — the body (discard-to-limit) has not been reached yet
    const sIdx = g.eventLog.findIndex(
      (e) =>
        e.t === "phase-started" &&
        e.player === "a" &&
        (e as { phase: string }).phase === "discard",
    );
    expect(sIdx).toBeGreaterThan(-1);
    const firstQ = g.eventLog
      .slice(sIdx + 1)
      .find((e) => e.t === "question-asked");
    expect(firstQ).toMatchObject({ question: { kind: "skill-offer", to: "a" } });
    const offer = g.pending!;
    expect(offer.kind).toBe("skill-offer");
    expect(offer.to).toBe("a");
    g.submit({ player: "a", questionId: offer.id, optionId: "yes" });
    const askedA = g.eventLog.filter(
      (e) =>
        e.t === "question-asked" &&
        e.question.kind === "discard-to-limit" &&
        e.question.to === "a",
    );
    expect(askedA).toHaveLength(0); // body voided
    const ended = g.eventLog
      .filter((e) => e.t === "phase-ended" && e.player === "a")
      .map((e) => (e as { phase: string }).phase);
    expect(ended).toContain("discard"); // start/end still pair
  });

  it("declining the offer lets the phase body run", () => {
    const g = driveToOffer();
    const offer = g.pending!;
    expect(offer.kind).toBe("skill-offer");
    g.submit({ player: "a", questionId: offer.id, optionId: "no" });
    const dq = g.pending!;
    expect(dq.kind).toBe("discard-to-limit");
    expect(dq.to).toBe("a"); // hand 5 over limit 1: the body DID run
  });
});
