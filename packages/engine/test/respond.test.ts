import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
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
