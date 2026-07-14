import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { CARD } from "../src/ids.js";

describe("attack", () => {
  it("dodge window names the attack, attacker, target, and demand", () => {
    const s = scenario([{ hand: ["attack"] }, {}]);
    s.play("p1", CARD.attack, "p2");
    const q = s.q();
    expect(q.kind).toBe("response-window");
    expect(q.context?.card?.defId).toBe(CARD.attack);
    expect(q.context?.source).toBe("p1");
    expect(q.context?.targets).toEqual(["p2"]);
    expect(q.context?.needed).toBe(1);
  });

  it("a warlord attacker demands two dodges", () => {
    const s = scenario([{ character: "warlord", hand: ["attack"] }, {}]);
    s.play("p1", CARD.attack, "p2");
    expect(s.q().context?.needed).toBe(2);
  });
});

describe("negate chain", () => {
  it("each window names the card it contests", () => {
    const s = scenario([
      { hand: ["draw-two"] },
      { hand: ["trick-negate"] },
      { hand: ["trick-negate"] },
    ]);
    s.play("p1", CARD.drawTwo);
    let q = s.q(); // window over draw-two; responders in seat order from p1
    expect(q.context?.card?.defId).toBe(CARD.drawTwo);
    expect(q.context?.source).toBe("p1");
    s.pass("p1");
    s.respond("p2", CARD.trickNegate);
    q = s.q(); // nested window: subject is p2's negate, already discarded
    expect(q.context?.card?.defId).toBe(CARD.trickNegate);
    expect(q.context?.source).toBe("p2");
    s.pass("p1");
    s.pass("p2");
    s.respond("p3", CARD.trickNegate);
    q = s.q(); // depth 2: subject is p3's negate over p2's negate
    expect(q.context?.card?.defId).toBe(CARD.trickNegate);
    expect(q.context?.source).toBe("p3");
    s.pass("p1");
    s.pass("p2");
    s.pass("p3");
    // two negates played = even count = the trick restores: p3's negate
    // cancels p2's, so draw-two resolves and p1 draws 2
    expect(s.hand("p1")).toHaveLength(2);
  });
});

describe("duel", () => {
  it("the demand names the duel card, the demanding opponent, and the demanded side", () => {
    const s = scenario([{ hand: ["duel"] }, { hand: ["attack"] }]);
    s.play("p1", CARD.duel, "p2");
    s.pass("p1");
    s.pass("p2"); // negate window over the duel
    const q = s.q();
    expect(q.to).toBe("p2");
    expect(q.context?.card?.defId).toBe(CARD.duel);
    expect(q.context?.source).toBe("p1");
    expect(q.context?.targets).toEqual(["p2"]);
  });
});

describe("mass attack", () => {
  it("each portion names the sweep card and the current target", () => {
    const s = scenario([{ hand: ["mass-attack-melee"] }, {}, {}]);
    s.play("p1", CARD.massAttackMelee);
    s.pass("p1");
    s.pass("p2");
    s.pass("p3"); // negate window over p2's portion
    const q = s.q(); // p2 must answer with an attack
    expect(q.to).toBe("p2");
    expect(q.context?.card?.defId).toBe(CARD.massAttackMelee);
    expect(q.context?.source).toBe("p1");
    expect(q.context?.targets).toEqual(["p2"]);
  });
});

describe("damage-redirect", () => {
  it("offer, chooses, and the rescue window all carry the damage story, with via", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: "deflector", hand: ["heal:heart:3"] },
      { hp: 1 },
    ]);
    s.play("p1", CARD.attack, "p2");
    s.pass("p2"); // no dodge; damage frame starts
    let q = s.q(); // skill offer to the deflector
    expect(q.kind).toBe("skill-offer");
    expect(q.context?.card?.defId).toBe(CARD.attack);
    expect(q.context?.source).toBe("p1");
    expect(q.context?.targets).toEqual(["p2"]);
    expect(q.context?.amount).toBe(1);
    s.choose("p2", "yes");
    q = s.q(); // pick the heart to pay
    expect(q.context?.card?.defId).toBe(CARD.attack);
    expect(q.context?.amount).toBe(1);
    s.answer("p2", (o) => o.id.startsWith("card:"));
    q = s.q(); // pick the transfer target
    expect(q.context?.card?.defId).toBe(CARD.attack);
    s.choose("p2", "p3");
    q = s.q(); // p3 at 1 hp takes 1: rescue window
    expect(q.kind).toBe("rescue-window");
    expect(q.context?.card?.defId).toBe(CARD.attack);
    expect(q.context?.source).toBe("p1"); // redirect reassigns target, never source
    expect(q.context?.targets).toEqual(["p3"]);
    expect(q.context?.needed).toBe(1);
    expect(q.context?.via).toBe("p2");
  });
});

describe("forced-discard", () => {
  it("the zone pick names the trick being resolved", () => {
    const s = scenario([{ hand: ["forced-discard"] }, { hand: ["dodge"] }]);
    s.play("p1", CARD.forcedDiscard, "p2");
    s.pass("p1");
    s.pass("p2"); // negate window over the trick
    const q = s.q(); // p1 picks a zone of p2's
    expect(q.kind).toBe("choose");
    expect(q.context?.card?.defId).toBe(CARD.forcedDiscard);
    expect(q.context?.source).toBe("p1");
    expect(q.context?.targets).toEqual(["p2"]);
  });
});
