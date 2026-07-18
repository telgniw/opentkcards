import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { CARD, CHARACTER } from "../src/ids.js";

// T8: the usurper's LORD skill (lord-guard) — verified classic mechanic.
// When the usurper needs to dodge, north-faction others may call in and
// play a dodge treated as played by HIM, but only while his player holds
// the public LEADER role. See skills.ts's SKILL.lordGuard for the mechanism
// (on-response-demanded + a guard sub-poll) and respond.test.ts's "response
// delegation" suite for the engine-level fixture contract this rests on.
describe("lord-guard (usurper, LORD skill)", () => {
  it("leader-usurper attacked, north guard present: guard offer, volunteer dodge, attack dodged, volunteer -1 hand card, lord's hand untouched", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.usurper, role: "leader", hand: ["heal"] },
      { character: CHARACTER.schemer, hand: ["dodge"] },
    ]);
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    // guard sub-poll: north others clockwise from the lord, dropping him
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p3");
    s.respond("p3", "dodge");
    expect(s.hp("p2")).toBe(4); // usurper maxHp 4: attack dodged, no damage
    expect(s.hand("p3")).toEqual([]); // the volunteer's card left THEIR hand
    expect(s.hand("p2")).toEqual(["heal"]); // the lord's hand is untouched
    expect(
      s.events().some(
        (e) => e.t === "cards-moved" && e.reason === "guard-response",
      ),
    ).toBe(true); // dedicated reason, distinct from the lord's own "response"
  });

  it("all guards decline: the lord is asked normally, his own dodge works", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.usurper, role: "leader", hand: ["dodge"] },
      { character: CHARACTER.schemer, hand: [] }, // no dodge: still asked, pass-only
    ]);
    s.play("p1", "attack", "p2");
    s.choose("p2", "yes");
    expect(s.q().to).toBe("p3");
    s.pass("p3"); // the only guard declines
    // no double-ask, no lost pass: falls straight through to the lord's own ask
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
    s.respond("p2", "dodge");
    expect(s.hp("p2")).toBe(4);
  });

  it("non-leader usurper: no guard offer at all", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.usurper, role: "rebel", hand: ["dodge"] },
      { character: CHARACTER.schemer, hand: ["dodge"] },
    ]);
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("response-window"); // asked directly, no skill-offer
    expect(s.q().to).toBe("p2");
    s.respond("p2", "dodge");
    expect(s.hp("p2")).toBe(4);
  });

  it("usurper leader with no north-faction others alive: no guard offer", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.usurper, role: "leader", hand: ["dodge"] },
      {}, // sc-blank: faction sc-faction, not north
    ]);
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
    s.respond("p2", "dodge");
    expect(s.hp("p2")).toBe(4);
  });

  it("a north character's own dodge window is unaffected: no guard offer for non-lord demands", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.usurper, role: "leader", hand: [] }, // alive lord, not targeted
      { character: CHARACTER.schemer, hand: ["dodge"] },
    ]);
    s.play("p1", "attack", "p3");
    // the usurper's lord-guard skill exists at the table but ctx.respond.to
    // is p3, not the usurper — its `when` must not fire regardless
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p3");
    s.respond("p3", "dodge");
    expect(s.hp("p3")).toBe(3); // schemer maxHp 3: dodged, no damage
  });

  it("warlord's double-dodge demand against the lord: each demanded card is independently delegatable", () => {
    const s = scenario([
      { character: CHARACTER.warlord, hand: ["attack"] },
      { character: CHARACTER.usurper, role: "leader", hand: [] },
      { character: CHARACTER.schemer, hand: ["dodge"] },
      { character: CHARACTER.prodigy, hand: ["dodge"] },
    ]);
    s.play("p1", "attack", "p2");
    // FIRST demanded card: offer, guard p3 volunteers
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    expect(s.q().to).toBe("p3");
    s.respond("p3", "dodge");
    // SECOND demanded card: a fresh offer, p3 now empty-handed (pass-only),
    // p4 volunteers
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    expect(s.q().to).toBe("p3");
    expect(s.q().options.map((o) => o.id)).toEqual(["pass"]);
    s.pass("p3");
    expect(s.q().to).toBe("p4");
    s.respond("p4", "dodge");
    // both demanded cards satisfied externally: attack fully dodged
    expect(s.hp("p2")).toBe(4);
    expect(s.hand("p3")).toEqual([]);
    expect(s.hand("p4")).toEqual([]);
    expect(s.hand("p2")).toEqual([]); // the lord's own hand was never touched
  });

  // C3-final fix: sweep()'s two response windows (tricks.ts) carried no
  // `demand` tag at all, so on-response-demanded fired with demand
  // undefined and this skill's `when` (demand === "dodge") never engaged —
  // even for the ranged sweep, whose per-target window demands exactly the
  // dodge lord-guard exists to delegate. The melee sweep's window demands an
  // attack instead, which must NOT engage this dodge-only lord skill.
  it("leader-usurper targeted by a RANGED mass attack with a north guard present: guard offer fires, volunteer's dodge saves the lord", () => {
    const s = scenario([
      { hand: ["mass-attack-ranged"] },
      { character: CHARACTER.usurper, role: "leader", hand: ["heal"] },
      { character: CHARACTER.schemer, hand: ["dodge"] },
    ]);
    s.play("p1", CARD.massAttackRanged);
    // negate window over p2's portion (aliveFromSelf order: p1, p2, p3);
    // nobody holds trick-negate
    s.pass("p1");
    s.pass("p2");
    s.pass("p3");
    // the ranged sweep's dodge demand now reaches lord-guard exactly like a
    // plain attack's dodge demand does
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p3"); // guard sub-poll: north others, dropping the lord
    s.respond("p3", "dodge");
    expect(s.hp("p2")).toBe(4); // usurper maxHp 4: dodged, no damage to the lord
    expect(s.hand("p3")).toEqual([]); // the volunteer's card left THEIR hand
    expect(s.hand("p2")).toEqual(["heal"]); // the lord's hand is untouched
    expect(
      s.events().some((e) => e.t === "cards-moved" && e.reason === "guard-response"),
    ).toBe(true);
  });

  it("leader-usurper targeted by a MELEE mass attack: no guard offer at all (demand \"attack\" != \"dodge\")", () => {
    const s = scenario([
      { hand: ["mass-attack-melee"] },
      { character: CHARACTER.usurper, role: "leader", hand: ["attack"] },
      { character: CHARACTER.schemer, hand: ["attack"] },
    ]);
    s.play("p1", CARD.massAttackMelee);
    s.pass("p1");
    s.pass("p2");
    s.pass("p3");
    // asked directly: the melee sweep's demand tag is "attack", not "dodge",
    // so lord-guard's `when` never fires for it
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
    s.respond("p2", "attack");
    expect(s.hp("p2")).toBe(4); // answered the demand himself: no damage
  });
});
