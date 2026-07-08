import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";

describe("duel", () => {
  it("target answers first; alternating attacks; loser takes 1 from the winner", () => {
    const s = scenario([
      { hand: ["duel", "attack:spade:3"] },
      { hand: ["attack:spade:4"] },
    ]);
    s.play("p1", "duel", "p2");
    s.pass("p1"); s.pass("p2"); // no negation
    s.respond("p2", "attack"); // target first
    s.respond("p1", "attack");
    s.pass("p2"); // out of attacks
    expect(s.hp("p2")).toBe(3);
    const dmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(dmg).toMatchObject({ source: "p1", target: "p2", amount: 1 });
  });

  it("a negate voids the whole duel before any exchange", () => {
    const s = scenario([
      { hand: ["duel"] },
      { hand: ["trick-negate", "attack:spade:4"] },
    ]);
    s.play("p1", "duel", "p2");
    s.pass("p1");
    s.respond("p2", "trick-negate");
    s.pass("p1"); s.pass("p2");
    expect(s.q().kind).toBe("play-phase-action"); // back to p1's loop
    expect(s.hp("p1")).toBe(4);
    expect(s.hp("p2")).toBe(4);
  });
});

describe("mass attacks", () => {
  it("melee sweep: seat-order targets answer with attack or take 1; negate voids one portion only", () => {
    const s = scenario([
      { hand: ["mass-attack-melee"] },
      { hand: ["attack:spade:3"] },
      { hand: ["trick-negate"] },
      {},
    ]);
    s.play("p1", "mass-attack-melee");
    // per-target negate window for p2's portion: all pass
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4");
    s.respond("p2", "attack");
    // p3's portion: p3 negates it; the guard window over the negate all-passes
    s.pass("p1"); s.pass("p2");
    s.respond("p3", "trick-negate");
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4");
    // p4's portion: all pass the negate window; p4 declines the response
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4");
    s.pass("p4");
    expect(s.hp("p2")).toBe(4);
    expect(s.hp("p3")).toBe(4);
    expect(s.hp("p4")).toBe(3);
  });

  it("ranged sweep demands dodge", () => {
    const s = scenario([{ hand: ["mass-attack-ranged"] }, { hand: ["dodge"] }, {}]);
    s.play("p1", "mass-attack-ranged");
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    s.respond("p2", "dodge");
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    s.pass("p3");
    expect(s.hp("p2")).toBe(4);
    expect(s.hp("p3")).toBe(3);
  });

  it("lethal mid-sweep portion resolves damage, rescue, and death before the next portion", () => {
    const s = scenario([
      { hand: ["mass-attack-melee"] },
      { hp: 1 },
      {},
    ]);
    s.play("p1", "mass-attack-melee");
    // p2's portion: negate window all-passes; p2 has no attack and declines
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    s.pass("p2");
    // the damage must resolve NOW: p2 drops to 0 and the rescue window opens
    // before p3's portion presents its negate window
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p2");
    // rescue fails: responders cycle in seat order from the dying player
    s.pass("p2"); s.pass("p3"); s.pass("p1");
    // p2 is dead before p3's portion proceeds
    expect(s.g.state.players[1]!.alive).toBe(false);
    // p3's portion runs normally; the negate window skips dead p2
    s.pass("p1"); s.pass("p3");
    s.pass("p3"); // declines the attack response
    expect(s.hp("p3")).toBe(3);
    expect(s.q().kind).toBe("play-phase-action");
  });

  it("stack depth survives an 8-player sweep with negation activity", () => {
    // 8 seats; p1 plays mass-attack-melee; p3 and p6 each hold one
    // trick-negate and negate their own portion when it comes up; nobody
    // else holds an attack or a negate. Every window is scripted so the
    // sweep's recursion (contested guard windows nested inside the sweep's
    // own per-portion negate windows, chained across 7 portions) exercises
    // the engine's composed-frame stack depth without a stub. The point is
    // that the pump completes with no stack-cap invariant crash and all 7
    // portions resolve. Expected hp: negated portions (p3, p6) stay at 4,
    // the rest drop to 3.
    const s = scenario([
      { hand: ["mass-attack-melee"] },
      {},
      { hand: ["trick-negate"] },
      {},
      {},
      { hand: ["trick-negate"] },
      {},
      {},
    ]);
    const all = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
    const passAll = () => all.forEach((p) => s.pass(p));

    s.play("p1", "mass-attack-melee");

    // portion p2: nobody negates -> attack window -> p2 has nothing -> damage
    passAll();
    s.pass("p2");

    // portion p3: p3 negates their own portion; the guard window all-passes
    s.pass("p1"); s.pass("p2");
    s.respond("p3", "trick-negate");
    passAll();

    // portion p4: damage
    passAll();
    s.pass("p4");

    // portion p5: damage
    passAll();
    s.pass("p5");

    // portion p6: p6 negates their own portion; the guard window all-passes
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4"); s.pass("p5");
    s.respond("p6", "trick-negate");
    passAll();

    // portion p7: damage
    passAll();
    s.pass("p7");

    // portion p8: damage
    passAll();
    s.pass("p8");

    expect(s.q().kind).toBe("play-phase-action"); // back to p1's loop
    expect(s.hp("p1")).toBe(4);
    expect(s.hp("p2")).toBe(3);
    expect(s.hp("p3")).toBe(4);
    expect(s.hp("p4")).toBe(3);
    expect(s.hp("p5")).toBe(3);
    expect(s.hp("p6")).toBe(4);
    expect(s.hp("p7")).toBe(3);
    expect(s.hp("p8")).toBe(3);
  });
});
