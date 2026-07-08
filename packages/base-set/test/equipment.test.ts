import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";

describe("equipment", () => {
  it("playing equipment from hand equips it into the slot", () => {
    const s = scenario([{ hand: ["weapon-range-2"] }, {}]);
    s.play("p1", "weapon-range-2");
    expect(s.g.state.players[0]!.equipment.map((c) => c.defId)).toEqual(["weapon-range-2"]);
  });

  it("weapon extends attack range to 2", () => {
    const s = scenario([
      { hand: ["attack:heart:4"], equipment: ["weapon-range-2"] },
      {}, {}, {},
    ]);
    s.play("p1", "attack", "p3"); // ring distance 2, now in range
    s.pass("p3");
    expect(s.hp("p3")).toBe(3);
  });

  it("mounts shift targeting distance both ways", () => {
    const s = scenario([
      { hand: ["attack:heart:4"] },
      { equipment: ["mount-plus-one"] },
      {},
    ]);
    // 3-player ring: base distance 1, +1 mount reads as 2: unreachable
    expect(() => s.play("p1", "attack", "p2")).toThrow(/no matching option/);
    const s2 = scenario([
      { hand: ["attack:heart:4"], equipment: ["mount-minus-one"] },
      { equipment: ["mount-plus-one"] },
      {},
    ]);
    s2.play("p1", "attack", "p2"); // -1 and +1 cancel
    s2.pass("p2");
    expect(s2.hp("p2")).toBe(3);
  });

  it("black-guard voids black attacks silently; the use is still consumed", () => {
    const s = scenario([
      { hand: ["attack:spade:3", "attack:heart:4"] },
      { equipment: ["armor-black-guard"] },
    ]);
    s.playCard("p1", "attack:spade:3", "p2");
    // voided: no dodge window ever opened, no damage
    expect(s.hp("p2")).toBe(4);
    expect(s.q().kind).toBe("play-phase-action"); // straight back to p1
    // once-per-phase already spent: the red attack cannot be played
    expect(() => s.play("p1", "attack", "p2")).toThrow(/no matching option/);
  });

  it("black-guard lets red attacks through and ignores trick damage", () => {
    const s = scenario([
      { hand: ["attack:heart:4", "mass-attack-melee"] },
      { equipment: ["armor-black-guard"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // dodge window DID open; declined
    expect(s.hp("p2")).toBe(3);
    // armor reads only attack cards: the mass trick still damages
    s.play("p1", "mass-attack-melee");
    s.pass("p1"); s.pass("p2"); // negate window
    s.pass("p2"); // response window: no attack to answer with
    expect(s.hp("p2")).toBe(2);
  });
});
