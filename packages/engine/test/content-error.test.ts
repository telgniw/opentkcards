import { describe, expect, it } from "vitest";
import { Game, type CardInstance, type ContentModule } from "../src/index.js";
import { ContentError } from "../src/errors.js";
import { buildRegistry } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { DamageFrame } from "../src/damage.js";
import { PlayLoopFrame } from "../src/play.js";
import { fixtures } from "./fixtures.js";

// Deliberately broken content, kept OUT of the fixtures module so the sim
// batch (which must report zero failures) never draws it.
const bombs: ContentModule = {
  id: "bombs",
  version: "0.0.1",
  cards: [
    {
      id: "fx-bomb",
      type: "basic",
      copies: [{ suit: "spade", rank: 1 }],
      targets: { count: 0 },
      resolve: () => {
        throw new Error("boom");
      },
    },
  ],
};

describe("content error wrapping", () => {
  it("a throwing card resolve surfaces as ContentError with context", () => {
    for (let seed = 1; seed < 300; seed++) {
      const g = Game.create({
        content: [fixtures, bombs],
        mode: "fx-mode",
        players: ["p1", "p2"].map((id) => ({ id, character: "fx-vanilla" })),
        seed,
      });
      const q = g.pending!;
      const opt = q.options.find(
        (o) =>
          o.action.type === "play-card" &&
          g.viewFor("p1").yourHand.find((c) => o.action.type === "play-card" && c.instanceId === o.action.card)
            ?.defId === "fx-bomb",
      );
      if (!opt) continue; // p1 does not hold the bomb this seed
      let err: unknown;
      try {
        g.submit({ player: "p1", questionId: q.id, optionId: opt.id });
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(ContentError);
      expect((err as ContentError).contentId).toBe("fx-bomb");
      expect((err as ContentError).during).toBe("card-resolve");
      expect(g.crashed).toBe(true); // poisoned, per the submit contract
      return;
    }
    throw new Error("no seed under 300 gives p1 the fx-bomb");
  });

  it("a throwing mode onDeath surfaces as ContentError", () => {
    const doomMode: ContentModule = {
      id: "doom",
      version: "0.0.1",
      modes: [
        {
          id: "fx-doom",
          seats: { min: 2, max: 8 },
          phases: [],
          setup: () => {},
          onDeath: () => {
            throw new Error("verdict machine broke");
          },
        },
      ],
    };
    const registry = buildRegistry([fixtures, doomMode]);
    const state = initialState({
      players: [
        { id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
        { id: "p2", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
      ],
      draw: [],
      rng: seedRng(1),
    });
    const g = Game.forTest(state, registry, "fx-doom");
    g._push(new DamageFrame("p1", "p2", 4));
    let err: unknown;
    try {
      g._pump();
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ContentError);
    expect((err as ContentError).during).toBe("mode-on-death");
    expect((err as ContentError).contentId).toBe("fx-doom");
  });

  it("a throwing response-window callback carries the registering card's id", () => {
    const trap: ContentModule = {
      id: "traps",
      version: "0.0.1",
      cards: [
        {
          id: "fx-trap",
          type: "trick",
          copies: [{ suit: "club", rank: 1 }],
          targets: { count: 0 },
          resolve: (ctx) => {
            ctx.openResponseWindow({
              responders: ctx.alivePlayers(),
              accept: () => false,
              prompt: "q.trap",
              onPlayed: () => {},
              onAllDeclined: () => {
                throw new Error("sprung");
              },
            });
          },
        },
      ],
    };
    for (let seed = 1; seed < 300; seed++) {
      const g = Game.create({
        content: [fixtures, trap],
        mode: "fx-mode",
        players: ["p1", "p2"].map((id) => ({ id, character: "fx-vanilla" })),
        seed,
      });
      const q = g.pending!;
      const opt = q.options.find(
        (o) =>
          o.action.type === "play-card" &&
          g.viewFor("p1").yourHand.find(
            (c) => o.action.type === "play-card" && c.instanceId === o.action.card,
          )?.defId === "fx-trap",
      );
      if (!opt) continue;
      let err: unknown;
      try {
        // all responders auto-pass through the window (accept is false), so
        // onAllDeclined throws during this submit... unless a pass question
        // intervenes; drain response windows until the throw
        g.submit({ player: "p1", questionId: q.id, optionId: opt.id });
        while (g.pending?.kind === "response-window") {
          const rq = g.pending;
          g.submit({
            player: rq.to,
            questionId: rq.id,
            optionId: rq.options.find((o) => o.action.type === "pass")!.id,
          });
        }
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(ContentError);
      expect((err as ContentError).during).toBe("response-callback");
      expect((err as ContentError).contentId).toBe("fx-trap");
      return;
    }
    throw new Error("no seed under 300 gives p1 the fx-trap");
  });

  // enumeration runs content hooks (playableWhen, targets.filter) while
  // building the play-phase question; a throw there must be attributed too
  function gameHolding(module: ContentModule, card: CardInstance): Game {
    const registry = buildRegistry([fixtures, module]);
    const state = initialState({
      players: [
        { id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
        { id: "p2", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
      ],
      draw: [card],
      rng: seedRng(1),
    });
    const g = Game.forTest(state, registry, "fx-mode");
    g._emit({
      t: "cards-moved",
      cards: [card.instanceId],
      from: { zone: "draw" },
      to: { zone: "hand", owner: "p1" },
      reason: "draw",
    });
    return g;
  }

  it("a throwing playableWhen surfaces as ContentError with the card id", () => {
    const cursed: ContentModule = {
      id: "cursed",
      version: "0.0.1",
      cards: [
        {
          id: "fx-cursed",
          type: "basic",
          copies: [{ suit: "spade", rank: 2 }],
          targets: { count: 0 },
          playableWhen: () => {
            throw new Error("undecidable");
          },
          resolve: () => {},
        },
      ],
    };
    const g = gameHolding(cursed, {
      instanceId: 1,
      defId: "fx-cursed",
      suit: "spade",
      rank: 2,
    });
    g._push(new PlayLoopFrame("p1"));
    let err: unknown;
    try {
      g._pump();
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ContentError);
    expect((err as ContentError).during).toBe("card-playable-when");
    expect((err as ContentError).contentId).toBe("fx-cursed");
  });

  it("a throwing targets.filter surfaces as ContentError with the card id", () => {
    const badAim: ContentModule = {
      id: "bad-aim",
      version: "0.0.1",
      cards: [
        {
          id: "fx-bad-aim",
          type: "basic",
          copies: [{ suit: "club", rank: 2 }],
          targets: {
            count: 1,
            filter: () => {
              throw new Error("no aim");
            },
          },
          resolve: () => {},
        },
      ],
    };
    const g = gameHolding(badAim, {
      instanceId: 1,
      defId: "fx-bad-aim",
      suit: "club",
      rank: 2,
    });
    g._push(new PlayLoopFrame("p1"));
    let err: unknown;
    try {
      g._pump();
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ContentError);
    expect((err as ContentError).during).toBe("card-target-filter");
    expect((err as ContentError).contentId).toBe("fx-bad-aim");
  });
});
