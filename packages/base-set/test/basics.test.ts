import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { COPIES } from "../src/deck.js";
import { baseSet, TRICK_IDS, BASIC_IDS } from "../src/index.js";

describe("roster", () => {
  // 10 at the base-set milestone; C3 extends it one character per task
  // starting with avenger (Task 9) — see characters.test.ts for the exact
  // per-character faction pin this count summarizes. Task 14 (idler) is the
  // LAST of C3's six new characters: 16 FINAL.
  it("is complete at 16 characters", () => {
    expect(baseSet.characters).toHaveLength(16);
  });
});

describe("trick-id table", () => {
  it("TRICK_IDS matches every kind-trick card def: no silent drift", () => {
    // a future trick added without a TRICK_IDS entry would silently escape
    // draw-on-trick; pin set equality so it fails here instead
    const trickDefs = baseSet.cards!.filter((c) => c.kind === "trick").map((c) => c.id);
    expect(new Set(trickDefs)).toEqual(TRICK_IDS);
  });
});

describe("basic-id table", () => {
  it("BASIC_IDS matches every kind-basic card def: no silent drift", () => {
    // mirrors the TRICK_IDS pin above; the idler's attack-toll (Task 14)
    // is the first consumer of this set
    const basicDefs = baseSet.cards!.filter((c) => c.kind === "basic").map((c) => c.id);
    expect(new Set(basicDefs)).toEqual(BASIC_IDS);
  });
});

describe("card kind", () => {
  it("pins every def's kind exactly: basic, trick, or equipment", () => {
    const table = Object.fromEntries(baseSet.cards!.map((c) => [c.id, c.kind]));
    expect(table).toEqual({
      attack: "basic",
      dodge: "basic",
      heal: "basic",
      "trick-negate": "trick",
      "draw-two": "trick",
      "forced-discard": "trick",
      "card-theft": "trick",
      duel: "trick",
      "mass-attack-melee": "trick",
      "mass-attack-ranged": "trick",
      "weapon-range-2": "equipment",
      "armor-black-guard": "equipment",
      "mount-plus-one": "equipment",
      "mount-minus-one": "equipment",
    });
  });
});

describe("deck bijection", () => {
  it("52 copies, every suit/rank pair exactly once, counts match the approved table", () => {
    const all = Object.values(COPIES).flat();
    expect(all).toHaveLength(52);
    expect(new Set(all.map((c) => `${c.suit}:${c.rank}`)).size).toBe(52);
    const counts = Object.fromEntries(
      Object.entries(COPIES).map(([id, list]) => [id, list.length]),
    );
    expect(counts).toMatchObject({
      attack: 16, dodge: 10, heal: 6, "trick-negate": 3, "draw-two": 3,
      "forced-discard": 3, "card-theft": 3, duel: 2,
      "mass-attack-melee": 1, "mass-attack-ranged": 1,
      "weapon-range-2": 1, "armor-black-guard": 1,
      "mount-plus-one": 1, "mount-minus-one": 1,
    });
    for (const def of baseSet.cards!) expect(def.copies).toBe(COPIES[def.id]);
  });

  // suit assignment is gameplay-relevant, not cosmetic: hearts in hand feed
  // the damage-redirect skill, and spade/club attacks are voided by
  // black-guard armor. a break here must be resolved by checking deck.ts
  // intent, not by re-pasting the new actual values.
  it("pins the exact suit/rank multiset per def", () => {
    const table = Object.fromEntries(
      Object.entries(COPIES).map(([id, list]) => [
        id,
        [...list].map((c) => `${c.suit}${c.rank}`).sort(),
      ]),
    );
    expect(table).toEqual({
      attack: [
        "club10", "club3", "club4", "club8", "club9",
        "diamond6", "diamond8", "diamond9",
        "heart10", "heart11", "heart4",
        "spade3", "spade4", "spade5", "spade8", "spade9",
      ],
      dodge: [
        "diamond10", "diamond11", "diamond2", "diamond3", "diamond4", "diamond5", "diamond7",
        "heart13", "heart2", "heart8",
      ],
      heal: ["diamond12", "heart12", "heart3", "heart6", "heart7", "heart9"],
      "trick-negate": ["club11", "diamond13", "spade11"],
      "draw-two": ["club13", "club7", "heart5"],
      "forced-discard": ["club6", "spade12", "spade2"],
      "card-theft": ["club12", "spade10", "spade13"],
      duel: ["club1", "spade1"],
      "mass-attack-melee": ["spade7"],
      "mass-attack-ranged": ["heart1"],
      "weapon-range-2": ["spade6"],
      "armor-black-guard": ["club2"],
      "mount-plus-one": ["club5"],
      "mount-minus-one": ["diamond1"],
    });
  });

  it("pins the rank domain to 1..13", () => {
    const bad = Object.values(COPIES)
      .flat()
      .filter((c) => c.rank < 1 || c.rank > 13)
      .map((c) => `${c.suit}${c.rank}`);
    expect(bad).toEqual([]);
  });
});

describe("attack and dodge", () => {
  it("hits at range 1 only, is dodged, and is once per play phase", () => {
    // 4 seats: a 3-seat ring makes every player mutually adjacent (distance
    // 1), so an out-of-range pair needs a 4th seat (p1-p3 sit at distance 2).
    const s = scenario([
      { hand: ["attack", "attack"] },
      { hand: ["dodge"] },
      {},
      {},
    ]);
    expect(() => s.play("p1", "attack", "p3")).toThrow(/no matching option/);
    s.play("p1", "attack", "p2");
    s.respond("p2", "dodge");
    expect(s.hp("p2")).toBe(4);
    expect(() => s.play("p1", "attack", "p2")).toThrow(/no matching option/);
  });

  it("declined dodge means 1 damage", () => {
    const s = scenario([{ hand: ["attack"] }, {}]);
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.hp("p2")).toBe(3);
  });
});

describe("heal", () => {
  it("is offered only when wounded and restores 1", () => {
    const s = scenario([{ hand: ["heal"], hp: 4 }, {}]);
    expect(() => s.play("p1", "heal")).toThrow(/no matching option/);
    const s2 = scenario([{ hand: ["heal"], hp: 2 }, {}]);
    s2.play("p1", "heal");
    expect(s2.hp("p1")).toBe(3);
  });

  it("rescues a dying player through the rescue window", () => {
    const s = scenario([
      { hand: ["attack"] },
      { hp: 1 },
      { hand: ["heal"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge: 1 damage, p2 dying
    // rescue: dying player first, then seat order (p2, p3, p1)
    s.pass("p2");
    s.respond("p3", "heal");
    expect(s.hp("p2")).toBe(1);
    expect(s.g.state.players[1]!.alive).toBe(true);
  });
});
