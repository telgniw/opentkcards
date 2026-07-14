import { describe, expect, it } from "vitest";
import { Narrator } from "../src/narrate.js";
import { mkCard, mkView } from "./helpers.js";

const attack = mkCard(17, "attack");
const dodge = mkCard(5, "dodge", "heart", 2);

describe("Narrator", () => {
  it("skips history on the first view (resume mid-game)", () => {
    const n = new Narrator();
    expect(n.update(mkView({ discardPile: [mkCard(1, "heal")] }))).toEqual([]);
  });

  it("announces a card entering resolution, nests its responses, then closes it", () => {
    const n = new Narrator();
    n.update(mkView());
    // attack enters resolution
    expect(
      n.update(mkView({ resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }] })),
    ).toEqual([">> resolving: attack#17(club9) by seat-0 -> seat-2"]);
    // target was being asked; the dodge lands in the pile while the attack resolves
    n.update(
      mkView({
        resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }],
        pending: { to: "seat-2", question: null },
      }),
    );
    expect(
      n.update(
        mkView({
          resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }],
          discardPile: [dodge],
        }),
      ),
    ).toEqual(["     - dodge#5(heart2) (after seat-2)"]);
    // attack finishes: one closing line, its own discard not repeated
    expect(n.update(mkView({ discardPile: [dodge, attack] }))).toEqual([
      ">> finished: attack#17(club9)",
    ]);
  });

  it("reports a reshuffle and resets its pile cursor", () => {
    const n = new Narrator();
    n.update(mkView({ discardPile: [dodge, attack] }));
    const lines = n.update(mkView({ discardPile: [] }));
    expect(lines).toEqual([">> discard pile reshuffled into the draw pile"]);
  });
});
