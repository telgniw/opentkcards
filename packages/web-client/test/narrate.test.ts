import { describe, expect, it } from "vitest";
import type { CardInstance } from "@opencards/server";
import { Narrator } from "../src/narrate.js";
import { mkCard, mkView } from "./helpers.js";

const label = (c: CardInstance): string => `${c.defId}!${c.instanceId}`;
const mkN = () => new Narrator(label);

describe("Narrator", () => {
  it("skips the first view (resume-safe) and narrates from the second", () => {
    const n = mkN();
    expect(n.update(mkView({ discardPile: [mkCard(1, "attack")] }))).toEqual([]);
    const lines = n.update(mkView({ discardPile: [mkCard(1, "attack"), mkCard(2, "dodge")] }));
    expect(lines).toEqual([">> discard: dodge!2"]);
  });

  it("nests discards under an active resolution and closes with finished", () => {
    const n = mkN();
    const attack = mkCard(9, "attack");
    n.update(mkView());
    const during = n.update(
      mkView({
        resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }],
        discardPile: [mkCard(3, "dodge")],
        pending: { to: "seat-2", question: null },
      }),
    );
    expect(during).toEqual([
      "     - dodge!3",
      ">> resolving: attack!9 by seat-0 -> seat-2",
    ]);
    const after = n.update(mkView({ discardPile: [mkCard(3, "dodge"), attack] }));
    expect(after).toEqual([">> finished: attack!9"]);
  });

  it("web mode: a nameOf constructor arg resolves playedBy/targets to character names in the resolving line", () => {
    const nameOf = (id: string): string => (id === "seat-0" ? "Warlord" : id === "seat-2" ? "Deflector" : id);
    const n = new Narrator(label, nameOf);
    const attack = mkCard(9, "attack");
    n.update(mkView());
    const lines = n.update(
      mkView({ resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }] }),
    );
    expect(lines).toEqual([">> resolving: attack!9 by Warlord -> Deflector"]);
  });

  it("identity default (no nameOf arg, e.g. terminal-style construction) still narrates raw seat-N", () => {
    const n = mkN();
    const attack = mkCard(9, "attack");
    n.update(mkView());
    const lines = n.update(
      mkView({ resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }] }),
    );
    expect(lines).toEqual([">> resolving: attack!9 by seat-0 -> seat-2"]);
  });

  it("web mode: the (after …) sequence tag resolves the previous-pending seat to a character name", () => {
    const nameOf = (id: string): string => (id === "seat-1" ? "Warlord" : id);
    const n = new Narrator(label, nameOf);
    n.update(mkView({ pending: { to: "seat-1", question: null } }));
    const lines = n.update(mkView({ discardPile: [mkCard(4, "heal")] }));
    expect(lines).toEqual([">> discard: heal!4 (after Warlord)"]);
  });

  it("tags sequence with the previously pending seat", () => {
    const n = mkN();
    n.update(mkView({ pending: { to: "seat-1", question: null } }));
    const lines = n.update(mkView({ discardPile: [mkCard(4, "heal")] }));
    expect(lines).toEqual([">> discard: heal!4 (after seat-1)"]);
  });

  it("announces a reshuffle when the pile shrinks", () => {
    const n = mkN();
    n.update(mkView({ discardPile: [mkCard(1, "attack"), mkCard(2, "dodge")] }));
    const lines = n.update(mkView({ discardPile: [] }));
    expect(lines).toEqual([">> discard pile reshuffled into the draw pile"]);
  });

  // Ports terminal-client's "announces a card entering resolution, nests its
  // responses, then closes it" case step-by-step (as opposed to the merged
  // update above), including the intermediate no-op update where only
  // `pending` changes.
  it("announces resolution, then a no-op update, then a tagged nested discard, then finishes without duplicating it", () => {
    const n = mkN();
    const attack = mkCard(17, "attack");
    const dodge = mkCard(5, "dodge");
    n.update(mkView());
    // attack enters resolution
    expect(
      n.update(mkView({ resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }] })),
    ).toEqual([">> resolving: attack!17 by seat-0 -> seat-2"]);
    // target is being asked; no pile or resolution change yet, so no lines
    expect(
      n.update(
        mkView({
          resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }],
          pending: { to: "seat-2", question: null },
        }),
      ),
    ).toEqual([]);
    // the dodge lands in the pile while the attack resolves, tagged with the
    // seat it followed
    expect(
      n.update(
        mkView({
          resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }],
          discardPile: [dodge],
        }),
      ),
    ).toEqual(["     - dodge!5 (after seat-2)"]);
    // attack finishes: one closing line, its own discard not repeated
    expect(n.update(mkView({ discardPile: [dodge, attack] }))).toEqual([
      ">> finished: attack!17",
    ]);
  });

  it("prints discard lines before finished lines when both happen in the same update", () => {
    const n = mkN();
    const attack = mkCard(17, "attack");
    const dodge = mkCard(5, "dodge");
    n.update(mkView());
    n.update(mkView({ resolution: [{ card: attack, playedBy: "seat-0", targets: ["seat-2"] }] }));
    // dodge and attack finish simultaneously: resolution is empty (attack
    // done), dodge is a top-level discard; discard prints before finished
    const lines = n.update(mkView({ discardPile: [dodge, attack] }));
    expect(lines).toEqual([
      ">> discard: dodge!5",
      ">> finished: attack!17",
    ]);
  });

  it("announces new equipment and skips already-present equipment on first view", () => {
    const n = mkN();
    const sword = mkCard(10, "weapon-range-2");
    // first view: equipment already present — no narration
    expect(
      n.update(mkView({
        seats: [
          { player: "seat-0", seat: 0, character: { id: "warlord", maxHp: 4, faction: "neutral" }, hp: 4, maxHp: 4, alive: true, handCount: 1, equipment: [sword], delayed: [], role: "leader" },
          { player: "seat-2", seat: 2, character: { id: "deflector", maxHp: 3, faction: "east" }, hp: 2, maxHp: 3, alive: true, handCount: 4, equipment: [], delayed: [], role: null },
        ],
      })),
    ).toEqual([]);
    // second view: new equipment appears on seat-2
    const shield = mkCard(11, "armor-black-guard");
    expect(
      n.update(mkView({
        seats: [
          { player: "seat-0", seat: 0, character: { id: "warlord", maxHp: 4, faction: "neutral" }, hp: 4, maxHp: 4, alive: true, handCount: 1, equipment: [sword], delayed: [], role: "leader" },
          { player: "seat-2", seat: 2, character: { id: "deflector", maxHp: 3, faction: "east" }, hp: 2, maxHp: 3, alive: true, handCount: 4, equipment: [shield], delayed: [], role: null },
        ],
      })),
    ).toEqual([">> equip: armor-black-guard!11 (seat-2)"]);
  });
});
