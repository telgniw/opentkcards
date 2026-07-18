import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { CHARACTER, SKILL } from "../src/ids.js";

// T13: the diverter's attack-divert — verified classic mechanic. When she
// becomes the SOLE target of ANOTHER player's attack, she may discard one of
// her own cards (hand or equipment) and transfer the attack to another
// player within HER OWN attack range (never the attacker, never herself).
// See skills.ts's SKILL.attackDivert and ctx.ts's retargetPlay (the T13
// engine piece this skill is the first content consumer of).
//
// Placement note: this lives in its own file (mirroring
// skills-rescue-boost.test.ts, skills-lord-guard.test.ts) rather than
// judgment-skills.test.ts — attack-divert has no judgment/verdict machinery
// at all, so the judgment-focused file is not a natural home for it.
describe("attack-divert (diverter)", () => {
  it("divert: the dodge window opens for the NEW target; undodged damage hits the new target with the ORIGINAL attacker as source; the diverter paid a card", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.diverter, hand: ["dodge"] },
      { hand: [] },
    ]);
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer"); // attack-divert, offered to p2
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    const payQ = s.q();
    expect(payQ.kind).toBe("choose"); // pick a card of her own to discard
    expect(payQ.to).toBe("p2");
    s.answer("p2", (o) => o.label === "card.dodge");
    const targetQ = s.q();
    expect(targetQ.kind).toBe("choose"); // pick the new target
    expect(targetQ.to).toBe("p2");
    expect(targetQ.options.map((o) => o.id)).toEqual(["p3"]);
    s.choose("p2", "p3");
    expect(
      s.events().some((e) => e.t === "play-retargeted" && e.from === "p2" && e.to === "p3"),
    ).toBe(true);
    const dodgeQ = s.q();
    expect(dodgeQ.kind).toBe("response-window"); // the dodge window now targets p3, not p2
    expect(dodgeQ.to).toBe("p3");
    expect(dodgeQ.context?.source).toBe("p1"); // the ORIGINAL attacker
    expect(dodgeQ.context?.targets).toEqual(["p3"]);
    const before = s.hp("p3");
    s.pass("p3"); // no dodge in hand: the attack lands
    expect(s.hp("p3")).toBe(before - 1);
    const dmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(dmg).toMatchObject({ source: "p1", target: "p3", amount: 1 });
    expect(s.hp("p2")).toBe(3); // the diverter herself never took the hit
    expect(s.hand("p2")).toEqual([]); // she paid her only card
  });

  it("out-of-range player absent from the divert-target menu", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.diverter, hand: ["dodge"] },
      { hand: [] }, // p3: distance 1 from p2 — in range
      { hand: [] }, // p4: distance 2 from p2 — out of her range
    ]);
    s.play("p1", "attack", "p2");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.dodge");
    const q = s.q();
    expect(q.kind).toBe("choose");
    expect(q.options.map((o) => o.id)).toEqual(["p3"]); // p4 never offered
  });

  it("the attacker never appears in the divert-target menu, even though he is within her range", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.diverter, hand: ["dodge"] },
      { hand: [] },
    ]);
    s.play("p1", "attack", "p2");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.dodge");
    const q = s.q();
    // in this 3-seat ring p1 (the attacker) is distance 1 from p2 — within
    // her range by the numbers alone — yet he is excluded specifically
    // because he is the attacker
    expect(q.options.map((o) => o.id)).not.toContain("p1");
    expect(q.options.map((o) => o.id)).toEqual(["p3"]);
  });

  it("no legal new target (2-player game): the offer never appears at all", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.diverter, hand: ["dodge"] },
    ]);
    s.play("p1", "attack", "p2");
    // straight to the dodge window; no skill-offer at all — the sole other
    // alive player is the attacker himself, never a legal new target
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
  });

  it("nothing of her own to pay with: the offer never appears either", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.diverter, hand: [] },
      { hand: [] },
    ]);
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
  });

  // Rider (e): chain ruling. p3 is ALSO a diverter (test-only second
  // copy), holds a payable card, and p2 (a legal further target for HER
  // attack-divert) is reachable — so if on-card-targeted re-fired for her
  // after p2's retarget, she would genuinely qualify for a fresh offer.
  // Pinned behavior: it does not. on-card-targeted fires exactly once per
  // play (see CardPlayFrame.retarget's doc in play.ts) — the classic 2008
  // ruleset has no re-fire either.
  it("chain ruling: a second diverter freshly named as the new target gets no fresh offer (single firing per play)", () => {
    const s = scenario(
      [
        { hand: ["attack"] },
        { character: CHARACTER.diverter, hand: ["dodge"] },
        { character: "test-diverter-2", hand: ["dodge"] },
      ],
      {
        extraCharacters: [
          { id: "test-diverter-2", maxHp: 3, skills: [SKILL.attackDivert], faction: "east" },
        ],
      },
    );
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.dodge");
    const targetQ = s.q();
    expect(targetQ.kind).toBe("choose");
    expect(targetQ.options.map((o) => o.id)).toEqual(["p3"]);
    s.choose("p2", "p3");
    // p3 (the second diverter) is now the SOLE target of this same attack
    // play and satisfies her own attack-divert `when` (payable card in
    // hand, p2 a legal further target) — yet gets no fresh skill-offer;
    // straight to her dodge window instead
    const next = s.q();
    expect(next.kind).toBe("response-window");
    expect(next.to).toBe("p3");
    expect(next.context?.source).toBe("p1"); // still the ORIGINAL attacker
    expect(s.hand("p3")).toEqual(["dodge"]); // untouched: never offered, never paid
  });

  // Rider (T13 review, Task 14): pins the EQUIPMENT-half of the pay pick —
  // pickOwnCard lets her discard a piece of HER OWN equipment, not just a
  // hand card. Here her ONLY payable card is a weapon that is ALSO the sole
  // reason a legal new target exists at all: p3 (adjacent, distance 1) wears
  // mount-plus-one (defense +1), so reaching him needs her weapon's range-2;
  // p4 (opposite, base distance 2) needs it too. Paying with that weapon
  // recomputes her candidates AFTER the payment (skills.ts's divertCandidates
  // call after pickOwnCard's callback) and finds nobody left in her
  // now-reverted range-1 reach: the divert fizzles rather than asking a
  // zero-option target question. No retarget happens; the attack proceeds
  // against HER, the original target.
  it("rider: paying with her only reach-extending weapon leaves no target in range — fizzle, the attack proceeds against her", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.diverter, hand: [], equipment: ["weapon-range-2"] },
      { equipment: ["mount-plus-one"] }, // distance 1 from p2, but defended to effective 2
      {}, // opposite p2 in the 4-seat ring: base distance 2
    ]);
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer"); // attack-divert still offered: she CAN pay (her weapon)
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    const payQ = s.q();
    expect(payQ.kind).toBe("choose");
    expect(payQ.options).toHaveLength(1); // her only payable card: the weapon
    s.answer("p2", (o) => o.label === "card.weapon-range-2");
    expect(s.g.state.discard.some((c) => c.defId === "weapon-range-2")).toBe(true);
    // fizzle: no further question from attack-divert at all — straight to
    // HER OWN dodge window, proving no retarget happened
    const next = s.q();
    expect(next.kind).toBe("response-window");
    expect(next.to).toBe("p2");
    expect(s.events().some((e) => e.t === "play-retargeted")).toBe(false);
    s.pass("p2"); // no dodge in hand: the attack lands on her
    expect(s.hp("p2")).toBe(before - 1);
    const dmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(dmg).toMatchObject({ source: "p1", target: "p2", amount: 1 });
  });

  // KNOWN DEVIATION (C3 final review, 2026-07-18 ruling): the classic rule
  // for the lock-skill armor (equipment.ts's blackGuardSkill) says it voids
  // black attacks however they arrive, including one that arrives by
  // divert. The current engine does not: the armor's before-card-played
  // trigger only ever reads the play's ORIGINAL targets, and this skill's
  // own retarget (on-card-targeted, later in the same play — see
  // ctx.retargetPlay) never re-consults the NEW target's armor. yi ruled:
  // ship this behavior for this milestone, pin it here with a positive
  // assertion on the dodge window and the resulting damage, and fix it in
  // a dedicated session directly following this milestone (see backlog).
  // When that fix lands, the dodge window and damage this test proves
  // below both disappear (the play is voided at retarget instead) and this
  // test's assertions flip to assert exactly that.
  it("KNOWN DEVIATION: a spade attack diverted onto a black-guard wearer is not voided — she gets a dodge window, and undodged damage lands", () => {
    const s = scenario([
      { hand: ["attack:spade:3"] },
      { character: CHARACTER.diverter, hand: ["dodge"] },
      { equipment: ["armor-black-guard"], hand: [] },
    ]);
    const before = s.hp("p3");
    s.playCard("p1", "attack:spade:3", "p2");
    expect(s.q().kind).toBe("skill-offer"); // attack-divert, offered to p2
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.dodge"); // pay her only hand card
    const targetQ = s.q();
    expect(targetQ.options.map((o) => o.id)).toEqual(["p3"]); // her only in-range candidate
    s.choose("p2", "p3");
    expect(
      s.events().some((e) => e.t === "play-retargeted" && e.from === "p2" && e.to === "p3"),
    ).toBe(true);
    // DEVIATION lands right here: classic says black-guard should void this
    // black attack for p3; instead a dodge window opens for her like any
    // other new target.
    const dodgeQ = s.q();
    expect(dodgeQ.kind).toBe("response-window");
    expect(dodgeQ.to).toBe("p3");
    expect(dodgeQ.context?.source).toBe("p1"); // the ORIGINAL attacker
    s.pass("p3"); // no dodge in hand: the attack lands, armor or no armor
    expect(s.hp("p3")).toBe(before - 1);
    const dmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(dmg).toMatchObject({ source: "p1", target: "p3", amount: 1 });
  });
});
