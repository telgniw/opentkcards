import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { ResponseWindowFrame } from "../src/respond.js";
import type { CardInstance } from "../src/events.js";
import { bareGame } from "./helpers.js";
import { fixtures } from "./fixtures.js";

function newGame(seed: number) {
  return Game.create({
    content: [fixtures],
    mode: "fx-mode",
    players: ["p1", "p2", "p3"].map((id) => ({ id, character: "fx-vanilla" })),
    seed,
  });
}

function playFromHand(g: Game, player: string, defId: string): void {
  const q = g.pending!;
  const opt = q.options.find(
    (o) =>
      o.action.type === "play-card" &&
      g.viewFor(player).yourHand.find(
        (c) => o.action.type === "play-card" && c.instanceId === o.action.card,
      )?.defId === defId,
  );
  if (!opt) throw new Error(`${player} cannot play ${defId} now`);
  g.submit({ player, questionId: q.id, optionId: opt.id });
}

function answer(g: Game, pick: (o: { action: { type: string } }) => boolean): void {
  const q = g.pending!;
  const opt = q.options.find(pick)!;
  g.submit({ player: q.to, questionId: q.id, optionId: opt.id });
}

function gameWhere(cond: (g: Game) => boolean): Game {
  for (let seed = 1; seed < 500; seed++) {
    const g = newGame(seed);
    if (cond(g)) return g;
  }
  throw new Error("no seed under 500 satisfies the setup");
}

const holds = (g: Game, p: string, defId: string) =>
  g.viewFor(p).yourHand.some((c) => c.defId === defId);

describe("response windows", () => {
  it("target is asked, declining applies damage", () => {
    const g = gameWhere((g) => holds(g, "p1", "fx-zap"));
    playFromHand(g, "p1", "fx-zap");
    const q = g.pending!;
    expect(q.kind).toBe("response-window");
    expect(q.to).not.toBe("p1");
    const target = q.to;
    answer(g, (o) => o.action.type === "pass");
    expect(g.state.players.find((p) => p.id === target)!.hp).toBe(3);
  });

  it("playing the shield prevents the damage", () => {
    const g = gameWhere(
      (g) =>
        holds(g, "p1", "fx-zap") &&
        (holds(g, "p2", "fx-shield") || holds(g, "p3", "fx-shield")),
    );
    // aim at whichever opponent holds a shield
    const shielded = holds(g, "p2", "fx-shield") ? "p2" : "p3";
    const q = g.pending!;
    const opt = q.options.find(
      (o) =>
        o.action.type === "play-card" &&
        o.action.targets[0] === shielded &&
        g.viewFor("p1").yourHand.find(
          (c) => o.action.type === "play-card" && c.instanceId === o.action.card,
        )?.defId === "fx-zap",
    )!;
    g.submit({ player: "p1", questionId: q.id, optionId: opt.id });
    answer(g, (o) => o.action.type === "respond-card");
    expect(g.state.players.find((p) => p.id === shielded)!.hp).toBe(4);
    // shield card left the responder's hand and reached discard
    expect(g.state.discard.some((c) => c.defId === "fx-shield")).toBe(true);
  });

  it("negation chain: negate, negate-the-negation, effect resolves (LIFO)", () => {
    const g = gameWhere(
      (g) =>
        holds(g, "p1", "fx-hex") &&
        holds(g, "p2", "fx-nullify") &&
        holds(g, "p3", "fx-nullify"),
    );
    playFromHand(g, "p1", "fx-hex");
    const played = g.eventLog.filter((e) => e.t === "card-played").at(-1)!;
    const target = played.targets[0]!;
    // play a nullify whenever offered, up to twice; pass otherwise
    let nullifiesPlayed = 0;
    while (g.pending?.kind === "response-window") {
      const q = g.pending;
      const play = q.options.find((o) => o.action.type === "respond-card");
      if (play && nullifiesPlayed < 2) {
        g.submit({ player: q.to, questionId: q.id, optionId: play.id });
        nullifiesPlayed++;
      } else {
        answer(g, (o) => o.action.type === "pass");
      }
    }
    expect(nullifiesPlayed).toBe(2);
    // even number of negations: hex resolves, target lost 1 hp
    expect(g.state.players.find((p) => p.id === target)!.hp).toBe(3);
  });

  it("a single negation voids the effect (odd count)", () => {
    const g = gameWhere(
      (g) =>
        holds(g, "p1", "fx-hex") &&
        (holds(g, "p2", "fx-nullify") || holds(g, "p3", "fx-nullify")),
    );
    playFromHand(g, "p1", "fx-hex");
    const played = g.eventLog.filter((e) => e.t === "card-played").at(-1)!;
    const target = played.targets[0]!;
    let nullifiesPlayed = 0;
    while (g.pending?.kind === "response-window") {
      const q = g.pending;
      const play = q.options.find((o) => o.action.type === "respond-card");
      if (play && nullifiesPlayed < 1) {
        g.submit({ player: q.to, questionId: q.id, optionId: play.id });
        nullifiesPlayed++;
      } else {
        answer(g, (o) => o.action.type === "pass");
      }
    }
    expect(nullifiesPlayed).toBe(1);
    expect(g.state.players.find((p) => p.id === target)!.hp).toBe(4); // voided
  });

  it("a responder with no matching card still gets a pass-only window", () => {
    const zapAtShieldless = (g: Game) =>
      g.pending!.options.find(
        (o) =>
          o.action.type === "play-card" &&
          g.viewFor("p1").yourHand.find(
            (c) =>
              o.action.type === "play-card" && c.instanceId === o.action.card,
          )?.defId === "fx-zap" &&
          !holds(g, o.action.targets[0]!, "fx-shield"),
      );
    const g = gameWhere((g) => holds(g, "p1", "fx-zap") && !!zapAtShieldless(g));
    const opt = zapAtShieldless(g)!;
    const target = (opt.action as { targets: string[] }).targets[0]!;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: opt.id });
    const q = g.pending!;
    // information hygiene: non-holders are asked too, with pass as the only
    // option — being asked must not prove you hold a response card
    expect(q.kind).toBe("response-window");
    expect(q.to).toBe(target);
    expect(q.options).toHaveLength(1);
    expect(q.options[0]!.action.type).toBe("pass");
  });

  it("chooseOption asks once and routes the chosen value", () => {
    const g = gameWhere((g) => holds(g, "p1", "fx-pick"));
    const before = g.viewFor("p1").yourHand.length;
    playFromHand(g, "p1", "fx-pick");
    const q = g.pending!;
    expect(q.kind).toBe("choose");
    expect(q.to).toBe("p1");
    const two = q.options.find((o) => o.id === "draw2")!;
    g.submit({ player: "p1", questionId: q.id, optionId: two.id });
    expect(g.viewFor("p1").yourHand.length).toBe(before + 1); // -1 played, +2 drawn
    expect(g.pending?.kind).toBe("play-phase-action");
  });
});

describe("N-card response windows", () => {
  const shield = (instanceId: number): CardInstance => ({
    instanceId,
    defId: "fx-shield",
    suit: "diamond",
    rank: 8,
  });

  it("collects two cards from one responder, then fires onPlayed once with both", () => {
    const g = bareGame(["a", "b"]);
    const b = g.state.players[1]!;
    b.hand.push(shield(960), shield(961));
    const got: number[][] = [];
    let declined = 0;
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: (c) => c.defId === "fx-shield",
          prompt: "q.respond-shield",
          count: 2,
          onPlayed: (_by, cards) => got.push(cards.map((c) => c.instanceId)),
          onAllDeclined: () => declined++,
        },
        "test",
      ),
    );
    g._pump();
    expect(g.pending!.to).toBe("b");
    g.submit({
      player: "b",
      questionId: g.pending!.id,
      optionId: "respond:960",
    });
    // same responder re-asked for the second card of the demand
    expect(g.pending!.to).toBe("b");
    expect(
      g.pending!.options.some((o) => o.id === "respond:960"),
    ).toBe(false);
    g.submit({
      player: "b",
      questionId: g.pending!.id,
      optionId: "respond:961",
    });
    expect(got).toEqual([[960, 961]]);
    expect(declined).toBe(0);
  });

  it("a partial response is wasted: card discarded, window falls to onAllDeclined", () => {
    const g = bareGame(["a", "b"]);
    const b = g.state.players[1]!;
    b.hand.push(shield(962));
    const got: number[][] = [];
    let declined = 0;
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: (c) => c.defId === "fx-shield",
          prompt: "q.respond-shield",
          count: 2,
          onPlayed: (_by, cards) => got.push(cards.map((c) => c.instanceId)),
          onAllDeclined: () => declined++,
        },
        "test",
      ),
    );
    g._pump();
    g.submit({
      player: "b",
      questionId: g.pending!.id,
      optionId: "respond:962",
    });
    expect(g.pending!.to).toBe("b");
    // the only shield already left the hand: the re-ask is pass-only
    expect(g.pending!.options.map((o) => o.id)).toEqual(["pass"]);
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "pass" });
    expect(declined).toBe(1);
    expect(got).toEqual([]);
    expect(g.state.discard.some((c) => c.instanceId === 962)).toBe(true);
  });

  it("count 2 with multiple responders: partial from the first, full from the second", () => {
    const g = bareGame(["a", "b", "c"]);
    const b = g.state.players[1]!;
    const c = g.state.players[2]!;
    b.hand.push(shield(963));
    c.hand.push(shield(964), shield(965));
    const got: number[][] = [];
    let declined = 0;
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b", "c"],
          accept: (card) => card.defId === "fx-shield",
          prompt: "q.respond-shield",
          count: 2,
          onPlayed: (_by, cards) => got.push(cards.map((card) => card.instanceId)),
          onAllDeclined: () => declined++,
        },
        "test",
      ),
    );
    g._pump();
    expect(g.pending!.to).toBe("b");
    g.submit({
      player: "b",
      questionId: g.pending!.id,
      optionId: "respond:963",
    });
    expect(g.pending!.to).toBe("b");
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "pass" });
    expect(g.pending!.to).toBe("c");
    g.submit({
      player: "c",
      questionId: g.pending!.id,
      optionId: "respond:964",
    });
    expect(g.pending!.to).toBe("c");
    g.submit({
      player: "c",
      questionId: g.pending!.id,
      optionId: "respond:965",
    });
    expect(got).toEqual([[964, 965]]);
    expect(declined).toBe(0);
    // b's partial contribution stayed wasted in the discard pile
    expect(g.state.discard.some((card) => card.instanceId === 963)).toBe(true);
  });
});

// T8: response delegation (on-response-demanded). fx-guard (owned by the
// ASKED responder) opens its own sub-poll over other alive players and, on
// an accepted contribution, calls ctx.respond.satisfy to answer the outer
// window AS the asked responder — see fixtures.ts and ctx.ts's
// RespondDemandPayload for the full shape; base-set's lord-guard is the
// first real consumer (see base-set/test/skills-lord-guard.test.ts).
describe("response delegation (on-response-demanded)", () => {
  const shield = (instanceId: number): CardInstance => ({
    instanceId,
    defId: "fx-shield",
    suit: "diamond",
    rank: 8,
  });

  it("volunteer's card leaves the volunteer's hand and the outer window completes for the asked player", () => {
    const g = bareGame(["a", "b", "c"], ["fx-vanilla", "fx-guarded", "fx-vanilla"]);
    const c = g.state.players[2]!;
    c.hand.push(shield(970));
    let onPlayedBy: string | undefined;
    let onPlayedCards: number[] = [];
    let declined = 0;
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: (card) => card.defId === "fx-shield",
          demand: "fx-guard-demand",
          prompt: "q.respond-shield",
          onPlayed: (by, cards) => {
            onPlayedBy = by;
            onPlayedCards = cards.map((c2) => c2.instanceId);
          },
          onAllDeclined: () => declined++,
        },
        "test",
      ),
    );
    g._pump();
    expect(g.pending!.kind).toBe("skill-offer");
    expect(g.pending!.to).toBe("b");
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "yes" });
    // sub-poll candidates: every OTHER alive player (a, c); a has no shield
    expect(g.pending!.to).toBe("a");
    g.submit({ player: "a", questionId: g.pending!.id, optionId: "pass" });
    expect(g.pending!.to).toBe("c");
    g.submit({ player: "c", questionId: g.pending!.id, optionId: "respond:970" });
    // attributed to b (the asked player), never c (who actually paid)
    expect(onPlayedBy).toBe("b");
    expect(onPlayedCards).toEqual([970]);
    expect(declined).toBe(0);
    expect(g.state.discard.some((card) => card.instanceId === 970)).toBe(true);
    expect(c.hand.some((card) => card.instanceId === 970)).toBe(false);
    expect(g.pending).toBeNull(); // window fully resolved, nothing left to ask
  });

  it("sub-poll all-decline returns to the asked player's normal ask", () => {
    const g = bareGame(["a", "b", "c"], ["fx-vanilla", "fx-guarded", "fx-vanilla"]);
    const b = g.state.players[1]!;
    b.hand.push(shield(971));
    let onPlayedBy: string | undefined;
    let declined = 0;
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: (card) => card.defId === "fx-shield",
          demand: "fx-guard-demand",
          prompt: "q.respond-shield",
          onPlayed: (by) => {
            onPlayedBy = by;
          },
          onAllDeclined: () => declined++,
        },
        "test",
      ),
    );
    g._pump();
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "yes" });
    // neither guard candidate (a, c) holds a shield: both decline
    expect(g.pending!.to).toBe("a");
    g.submit({ player: "a", questionId: g.pending!.id, optionId: "pass" });
    expect(g.pending!.to).toBe("c");
    g.submit({ player: "c", questionId: g.pending!.id, optionId: "pass" });
    // no lost pass, no double-ask: falls straight through to b's own ask
    expect(g.pending!.kind).toBe("response-window");
    expect(g.pending!.to).toBe("b");
    expect(g.pending!.options.some((o) => o.id === "respond:971")).toBe(true);
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "respond:971" });
    expect(onPlayedBy).toBe("b");
    expect(declined).toBe(0);
    expect(g.state.discard.some((card) => card.instanceId === 971)).toBe(true);
  });

  it("fires only when a responder is actually about to be asked (not for auto-skip paths)", () => {
    const g = bareGame(["a", "b", "c"], ["fx-vanilla", "fx-warden", "fx-vanilla"]);
    // material for fx-warden's forced draw to consume IF the seam wrongly
    // fired for the dead responder below (an empty pile would fizzle the
    // draw silently either way, making the assertion vacuous)
    g.state.draw.push({ instanceId: 999, defId: "fx-blank", suit: "spade", rank: 1 });
    g.state.players[2]!.alive = false; // c is dead
    const before = g.state.players[1]!.hand.length;
    let declined = 0;
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["c"], // dead: auto-skip, never actually asked
          accept: (card) => card.defId === "fx-shield",
          demand: "fx-guard-demand",
          prompt: "q.respond-shield",
          onPlayed: () => {},
          onAllDeclined: () => declined++,
        },
        "test",
      ),
    );
    g._pump();
    expect(declined).toBe(1); // window closed via onAllDeclined: c was auto-skipped
    expect(g.state.players[1]!.hand.length).toBe(before); // fx-warden never drew: the seam never fired
  });
});
