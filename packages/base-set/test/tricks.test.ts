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

  it("all three negate copies chain out: odd count voids the trick", () => {
    const s = scenario([
      { hand: ["draw-two", "trick-negate"] },
      { hand: ["trick-negate", "trick-negate"] },
    ]);
    s.play("p1", "draw-two");
    // window 1 guards draw-two: p1 declines, p2 plays negate 1
    s.pass("p1");
    s.respond("p2", "trick-negate");
    // window 2 guards negate 1: p1 (asked first) plays negate 2
    s.respond("p1", "trick-negate");
    // window 3 guards negate 2: p1 is out of negates, p2 plays negate 3
    s.pass("p1");
    s.respond("p2", "trick-negate");
    // window 4 guards negate 3: everyone is exhausted -> negate 3 stands ->
    // negate 2 void -> negate 1 stands -> draw-two void
    s.pass("p1");
    s.pass("p2");
    expect(s.hand("p1")).toHaveLength(0); // no draw happened
    expect(
      s.g.state.discard.filter((c) => c.defId === "trick-negate"),
    ).toHaveLength(3);
  });

  it("a player can negate their own trick", () => {
    const s = scenario([{ hand: ["draw-two", "trick-negate"] }, {}]);
    s.play("p1", "draw-two");
    // window 1 asks p1 first: p1 negates their own draw-two
    s.respond("p1", "trick-negate");
    // window 2 guards the negate: nobody contests it
    s.pass("p1");
    s.pass("p2");
    expect(s.hand("p1")).toHaveLength(0); // the draw never happened
  });

  it("negate window asks from the caster's seat, not seat-0", () => {
    // p1 is seat 0 but ends their turn without playing, so p2 becomes the
    // active turn player and casts draw-two. Reference rule: nullification
    // is asked starting from the turn player (the caster) in turn order.
    const s = scenario([{}, { hand: ["draw-two"] }, {}, {}]);
    s.pass("p1");
    s.play("p2", "draw-two");
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      const to = s.q().to;
      order.push(to);
      s.pass(to);
    }
    expect(order).toEqual(["p2", "p3", "p4", "p1"]); // caster-anchored, not seat-0 first
    expect(s.hand("p2")).toHaveLength(2); // uncontested: draw-two resolves
  });
});

describe("forced-discard and card-theft", () => {
  it("chooser picks a zone: hand is blind-random, equipment is exact", () => {
    // rig note: real equipment defs exist (see equipment.test.ts), but this
    // rig uses heal as a stand-in since the zone-pick logic under test only
    // reads the equipment array, never the def type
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

  it("card-theft of an equipped card lands in the thief's hand, not discard", () => {
    // same rig note as above: any deck card can occupy the equipment zone
    // (the harness does not enforce slot rules on rigged setup)
    const s = scenario([
      { hand: ["card-theft"] },
      { equipment: ["heal"] },
    ]);
    s.play("p1", "card-theft", "p2");
    s.pass("p1"); s.pass("p2");
    const equipOpt = s.q().options.find((o) => o.id.startsWith("equip:"))!;
    expect(equipOpt).toBeDefined();
    s.choose("p1", equipOpt.id);
    expect(s.hand("p1")).toContain("heal");
    expect(s.g.state.players[1]!.equipment).toHaveLength(0);
    expect(s.g.state.discard.some((c) => c.defId === "heal")).toBe(false);
  });

  it("forced-discard of the hand zone blind-discards a hand card", () => {
    const s = scenario([{ hand: ["forced-discard"] }, { hand: ["dodge"] }]);
    s.play("p1", "forced-discard", "p2");
    s.pass("p1"); s.pass("p2");
    s.choose("p1", "hand");
    expect(s.hand("p2")).toHaveLength(0);
    expect(s.g.state.discard.some((c) => c.defId === "dodge")).toBe(true);
  });

  it("a target with nothing to take is a clean no-op", () => {
    const s = scenario([{ hand: ["forced-discard"] }, {}]);
    s.play("p1", "forced-discard", "p2");
    s.pass("p1"); s.pass("p2");
    // no zones to pick: resolution completes without a choose question
    expect(s.q().kind).toBe("play-phase-action");
  });
});
