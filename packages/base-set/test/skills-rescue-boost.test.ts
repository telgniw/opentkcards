import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { CHARACTER, ROLE } from "../src/ids.js";

// T12: the sovereign's LORD skill (rescue-boost) — verified classic
// mechanic. While the sovereign's player holds the public LEADER role,
// another EAST-faction character's heal toward saving him from dying
// recovers +1 (the engine reads that contribution as value 2 instead of 1 —
// see damage.ts's rescueValue and skills.ts's SKILL.rescueBoost, a pure
// StatModifiers.rescueValueWithSameFaction marker, no trigger at all).
//
// Every scenario here rigs the sovereign to hp 0 before the lethal attack
// lands (SeatSpec.hp is raw setup-time state, same idiom as engine-level
// fixture tests): base-set's only damage source is a flat 1-per-hit, so an
// hp-0 target absorbing 1 more damage produces a 2 deficit
// (amount 1 - preHp 0 + 1 = 2) — the smallest rig that exercises a boost
// actually mattering (a 1 deficit is already covered by an unboosted heal).
describe("rescue-boost (sovereign, LORD skill)", () => {
  it("leader sovereign dying with a 2 deficit: one east contributor's heal saves him", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.sovereign, role: ROLE.leader, hp: 0, hand: [] },
      { character: CHARACTER.deflector, hand: ["heal"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card: the attack lands
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p2"); // dying player asked first; no rescue card
    s.pass("p2");
    expect(s.q().to).toBe("p3"); // east contributor
    s.respond("p3", "heal");
    // saved by the ONE boosted card: value 2 (1 base + 1 bonus) clears the
    // 2 deficit outright — no re-ask for a second rescue card
    expect(s.g.pending?.kind).not.toBe("rescue-window");
    expect(s.hp("p2")).toBe(1);
    expect(s.hand("p3")).toEqual([]); // exactly one card left the contributor's hand
  });

  it("a west contributor's heal counts 1: a 2 deficit is not covered by one card", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.sovereign, role: ROLE.leader, hp: 0, hand: [] },
      { character: CHARACTER.berserker, hand: ["heal"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.q().to).toBe("p2");
    s.pass("p2");
    expect(s.q().to).toBe("p3");
    s.respond("p3", "heal");
    // unboosted value 1: deficit still 1, the window continues (re-asks the
    // same responder, now empty-handed)
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p3");
    expect(s.hand("p3")).toEqual([]);
  });

  it("the sovereign's own heal counts 1: a 2 deficit is not covered by his own one card", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.sovereign, role: ROLE.leader, hp: 0, hand: ["heal"] },
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // heal is not a dodge card: only pass is offered here
    expect(s.q().to).toBe("p2");
    s.respond("p2", "heal");
    // self-contribution is excluded from the boost regardless of faction or
    // role: value stays 1, deficit still 1, window continues (re-asked)
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p2");
    expect(s.hand("p2")).toEqual([]);
  });

  it("non-leader sovereign: an east contributor's heal counts 1 (no boost)", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.sovereign, role: ROLE.rebel, hp: 0, hand: [] },
      { character: CHARACTER.deflector, hand: ["heal"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.q().to).toBe("p2");
    s.pass("p2");
    expect(s.q().to).toBe("p3");
    s.respond("p3", "heal");
    // the gate (roleOf(sovereign) === leader) fails: unboosted value 1,
    // deficit still 1, window continues
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p3");
    expect(s.hand("p3")).toEqual([]);
  });
});
