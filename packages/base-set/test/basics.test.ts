import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { COPIES } from "../src/deck.js";
import { baseSet, TRICK_IDS } from "../src/index.js";

describe("roster", () => {
  it("is complete at 10 characters", () => {
    expect(baseSet.characters).toHaveLength(10);
  });
});

describe("trick-id table", () => {
  it("TRICK_IDS matches every type-trick card def: no silent drift", () => {
    // a future trick added without a TRICK_IDS entry would silently escape
    // draw-on-trick; pin set equality so it fails here instead
    const trickDefs = baseSet.cards!.filter((c) => c.type === "trick").map((c) => c.id);
    expect(new Set(trickDefs)).toEqual(TRICK_IDS);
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
