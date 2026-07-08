import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";

describe("trick-negate chains", () => {
  it("one negate voids draw-two; negate-the-negate restores it", () => {
    const s = scenario([
      { hand: ["draw-two"] },
      { hand: ["trick-negate", "trick-negate"] },
    ]);
    s.play("p1", "draw-two");
    // window 1 guards draw-two: p1 declines, p2 negates
    s.pass("p1");
    s.respond("p2", "trick-negate");
    // window 2 guards negate 1: p1 declines, p2 negates their own negate
    s.pass("p1");
    s.respond("p2", "trick-negate");
    // window 3 guards negate 2: everyone declines -> negate 2 stands ->
    // negate 1 void -> draw-two resolves
    s.pass("p1");
    s.pass("p2");
    expect(s.hand("p1")).toHaveLength(2);
  });

  it("a single uncontested negate voids the trick", () => {
    const s = scenario([{ hand: ["draw-two"] }, { hand: ["trick-negate"] }]);
    s.play("p1", "draw-two");
    s.pass("p1");
    s.respond("p2", "trick-negate");
    s.pass("p1");
    s.pass("p2");
    expect(s.hand("p1")).toHaveLength(0);
  });
});

describe("forced-discard and card-theft", () => {
  it("chooser picks a zone: hand is blind-random, equipment is exact", () => {
    // rig note: equipment card defs land in a later task, so the zone is
    // rigged with an existing deck card (heal); the zone-pick logic under
    // test only reads the equipment array, never the def type
    const s = scenario([
      { hand: ["forced-discard"] },
      { hand: ["dodge"], equipment: ["heal"] },
    ]);
    s.play("p1", "forced-discard", "p2");
    s.pass("p1"); s.pass("p2"); // nobody negates
    const q = s.q();
    expect(q.to).toBe("p1");
    expect(q.options.map((o) => o.id)).toContain("hand");
    const equipOpt = q.options.find((o) => o.id.startsWith("equip:"))!;
    expect(equipOpt).toBeDefined();
    s.choose("p1", equipOpt.id);
    expect(s.g.state.players[1]!.equipment).toHaveLength(0);
    expect(s.g.state.discard.some((c) => c.defId === "heal")).toBe(true);
  });

  it("card-theft takes the card and respects range 1", () => {
    const s = scenario([
      { hand: ["card-theft"] },
      { hand: ["dodge"] },
      {},
      {},
    ]);
    // 4 seats: p3 is at ring distance 2 -> not targetable
    expect(() => s.play("p1", "card-theft", "p3")).toThrow(/no matching option/);
    s.play("p1", "card-theft", "p2");
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4");
    s.choose("p1", "hand");
    expect(s.hand("p1")).toContain("dodge");
    expect(s.hand("p2")).toHaveLength(0);
  });

  it("a target with nothing to take is a clean no-op", () => {
    const s = scenario([{ hand: ["forced-discard"] }, {}]);
    s.play("p1", "forced-discard", "p2");
    s.pass("p1"); s.pass("p2");
    // no zones to pick: resolution completes without a choose question
    expect(s.q().kind).toBe("play-phase-action");
  });
});
