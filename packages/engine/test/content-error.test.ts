import { describe, expect, it } from "vitest";
import { Game, type ContentModule } from "../src/index.js";
import { ContentError } from "../src/errors.js";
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
});
