import { describe, expect, it } from "vitest";
import type { CardDef } from "@opencards/engine";
import { scenario } from "./scenario.js";
import { CHARACTER, SKILL } from "../src/ids.js";
import { skills } from "../src/skills.js";

// test-only card: deals 2 damage in one hit. No base-set card deals more
// than 1, so the multi-point draw-two-distribute activation needs this to
// exercise a 2-point damage event.
const bigHit: CardDef = {
  id: "test-big-hit",
  kind: "basic",
  copies: [{ suit: "spade", rank: 1 }],
  targets: { count: 1 },
  resolve: (ctx, targets, card) => ctx.dealDamage(targets[0]!, 2, { card }),
};

describe("claim-damage-card", () => {
  it("usurper claims the attack card that dealt the damage", () => {
    const s = scenario([{ hand: ["attack"] }, { character: CHARACTER.usurper }]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> 1 damage
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    expect(s.hand("p2")).toContain("attack");
    expect(s.hp("p2")).toBe(3); // usurper maxHp 4
  });

  it("in a duel, claims the duel card itself; attacks played inside are already discarded", () => {
    const s = scenario([
      { hand: ["duel", "attack:spade:3"] },
      { hand: ["attack:spade:4"], character: CHARACTER.usurper },
    ]);
    s.play("p1", "duel", "p2");
    s.pass("p1"); s.pass("p2"); // no negation
    s.respond("p2", "attack"); // target answers first
    s.respond("p1", "attack");
    s.pass("p2"); // out of attacks: p2 takes 1 from p1, card = the duel
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    expect(s.hand("p2")).toContain("duel");
    expect(s.hp("p2")).toBe(3); // usurper maxHp 4
    // the attacks played as responses never entered resolution: unclaimable
    expect(
      s.g.state.discard.some((c) => c.defId === "attack" && c.suit === "spade" && c.rank === 3),
    ).toBe(true);
    expect(
      s.g.state.discard.some((c) => c.defId === "attack" && c.suit === "spade" && c.rank === 4),
    ).toBe(true);
  });
});

describe("claim-source-card", () => {
  it("offers blind hand and exact equipment zones; blind pick shrinks the source's hand by 1", () => {
    const s = scenario([
      { hand: ["attack:heart:4", "dodge"], equipment: ["weapon-range-2"] },
      { character: CHARACTER.schemer },
    ]);
    const attackCard = s.g.state.players[0]!.hand.find((c) => c.defId === "attack")!;
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> 1 damage
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    const zoneQ = s.q();
    expect(zoneQ.kind).toBe("choose");
    // the zone pick names the damaging card, mirroring forced-discard's
    // pick, so clients can show "picking a card because of the attack"
    expect(zoneQ.context?.card?.instanceId).toBe(attackCard.instanceId);
    expect(zoneQ.context?.card?.defId).toBe("attack");
    expect(zoneQ.options.some((o) => o.id === "hand")).toBe(true);
    expect(zoneQ.options.some((o) => o.id.startsWith("equip:"))).toBe(true);
    s.choose("p2", "hand");
    expect(s.hand("p1")).toHaveLength(0); // "dodge" left p1's hand
    expect(s.hand("p2")).toContain("dodge");
    expect(s.g.state.players[0]!.equipment).toHaveLength(1); // equipment untouched
    expect(s.hp("p2")).toBe(2); // schemer maxHp 3
  });
});

describe("draw-two-distribute", () => {
  it("single point: draws 2, gives one to another player, keeps the other", () => {
    const s = scenario([{ hand: ["attack"] }, { character: CHARACTER.prodigy }, {}]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> 1 damage
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    s.choose("p2", "p3"); // give first drawn card to p3
    s.choose("p2", "p2"); // keep the second
    expect(s.hand("p3")).toHaveLength(1);
    expect(s.hand("p2")).toHaveLength(1);
    expect(s.hp("p2")).toBe(2); // prodigy maxHp 3
  });

  it("give-card menu starts with the owner, then rotates clockwise", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.prodigy },
      {},
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> 1 damage
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    const giveQ = s.q();
    // owner (p2) first, then clockwise: p3, p4, p1 — NOT the absolute-order
    // p1, p2, p3, p4
    expect(giveQ.options.map((o) => o.id)).toEqual(["p2", "p3", "p4", "p1"]);
  });

  it("multi-point via a test-only 2-damage card: two separately declinable activations", () => {
    const s = scenario(
      [{ hand: ["test-big-hit"] }, { character: CHARACTER.prodigy }],
      { extraCards: [bigHit] },
    );
    s.play("p1", "test-big-hit", "p2");
    expect(s.hp("p2")).toBe(1); // prodigy maxHp 3, 2-damage hit
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    // point 1
    s.choose("p2", "p1");
    s.choose("p2", "p2");
    // re-offer for point 2
    expect(s.q().kind).toBe("choose");
    s.choose("p2", "yes");
    // point 2
    s.choose("p2", "p1");
    s.choose("p2", "p2");
    expect(s.hand("p1")).toHaveLength(2); // 1 per point
    expect(s.hand("p2")).toHaveLength(2); // kept 1 per point
    expect(s.q().kind).toBe("play-phase-action");
  });

  it("declining the second point stops the chain", () => {
    const s = scenario(
      [{ hand: ["test-big-hit"] }, { character: CHARACTER.prodigy }],
      { extraCards: [bigHit] },
    );
    s.play("p1", "test-big-hit", "p2");
    s.choose("p2", "yes");
    s.choose("p2", "p1");
    s.choose("p2", "p2");
    s.choose("p2", "no"); // decline the second activation
    expect(s.hand("p1")).toHaveLength(1);
    expect(s.hand("p2")).toHaveLength(1);
    expect(s.q().kind).toBe("play-phase-action");
  });

  it("while dying: rescue failing means the offer never surfaces (dead are ineligible)", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.prodigy, hp: 1 },
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> lethal
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p2");
    s.pass("p2"); // p2 holds no rescue card
    s.pass("p3");
    s.pass("p1");
    expect(s.g.state.players[1]!.alive).toBe(false);
    expect(s.hand("p2")).toHaveLength(0); // draw-two-distribute never fired
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
  });

  it("while dying: a successful rescue lets the offer surface afterward", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.prodigy, hp: 1 },
      { hand: ["heal"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> lethal
    expect(s.q().kind).toBe("rescue-window");
    expect(s.q().to).toBe("p2");
    s.pass("p2"); // p2 holds no rescue card
    s.respond("p3", "heal"); // saves p2 at 1 hp
    expect(s.hp("p2")).toBe(1);
    expect(s.g.state.players[1]!.alive).toBe(true);
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "no");
    expect(s.hand("p2")).toHaveLength(0);
    expect(s.q().kind).toBe("play-phase-action");
  });
});

describe("damage-redirect", () => {
  it("damage-redirect is one skill id covering transfer and receiver draw", () => {
    const def = skills.find((s) => s.id === SKILL.damageRedirect)!;
    const ats = (def.triggers ?? []).map((b) => b.at).sort();
    expect(ats).toEqual(["after-damage-applied", "before-damage-applied"]);
    expect(skills.some((s) => s.id === "damage-redirect-draw")).toBe(false);
  });

  it("full flow: discards a chosen heart, redirects to a non-self target, receiver draws lost hp", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.deflector, hand: ["heal:heart:3"] },
      { hp: 2 },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card; declines the response window
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    const heartQ = s.q();
    expect(heartQ.kind).toBe("choose");
    s.answer("p2", (o) => o.label === "card.heal");
    const targetQ = s.q();
    expect(targetQ.kind).toBe("choose");
    expect(targetQ.options.map((o) => o.id).sort()).toEqual(["p1", "p3"]); // no self option
    s.choose("p2", "p3");
    expect(s.hp("p2")).toBe(3); // deflector maxHp 3, untouched
    expect(s.hp("p3")).toBe(1); // 2 - 1 redirected damage
    expect(s.g.state.discard.some((c) => c.defId === "heal")).toBe(true);
    const dmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(dmg).toMatchObject({ source: "p1", target: "p3", amount: 1 });
    expect(s.hand("p3")).toHaveLength(3); // lost hp after damage: maxHp 4 - hp 1
  });

  it("spades-as-hearts: the deflector's spade hand cards satisfy the heart requirement and discard as fuel", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.deflector, hand: ["attack:spade:9"] }, // no heart card at all
      { hp: 2 },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card; declines the response window
    expect(s.q().kind).toBe("skill-offer"); // offered despite holding no red heart
    s.choose("p2", "yes");
    const heartQ = s.q();
    expect(heartQ.kind).toBe("choose");
    // the spade attack itself is the only option: it reads as heart
    expect(heartQ.options.map((o) => o.label)).toEqual(["card.attack"]);
    s.answer("p2", (o) => o.label === "card.attack");
    s.choose("p2", "p3");
    expect(s.hp("p2")).toBe(3); // deflector maxHp 3, untouched
    expect(s.hp("p3")).toBe(1); // 2 - 1 redirected damage
    // the spade card discarded as fuel, unchanged suit in the discard pile
    expect(
      s.g.state.discard.some((c) => c.defId === "attack" && c.suit === "spade" && c.rank === 9),
    ).toBe(true);
  });

  it("transfer-target menu rotates clockwise from the owner, not absolute seat order", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.deflector, hand: ["heal:heart:3"] },
      {},
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card; declines the response window
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.heal");
    const targetQ = s.q();
    // clockwise from owner p2, owner dropped: p3, p4, p1 — NOT the
    // absolute-order p1, p3, p4
    expect(targetQ.options.map((o) => o.id)).toEqual(["p3", "p4", "p1"]);
  });

  it("offer-time dedup: a declined offer is not re-offered; the second of two deflectors is offered exactly once", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.deflector, hand: ["heal:heart:3"] },
      { character: CHARACTER.deflector, hand: ["heal:heart:6"] },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card; declines the response window
    // pass 1: p2's damage-redirect offered (natural queue order)
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.heal");
    s.choose("p2", "p3"); // redirect onto p3
    // still within pass 1: p3's damage-redirect gets a natural look
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p3");
    s.choose("p3", "no"); // declines
    // no further offer to p3, including through the apply-stage re-fire pass
    expect(s.hp("p2")).toBe(3); // deflector maxHp 3, untouched
    expect(s.hp("p3")).toBe(2); // deflector maxHp 3, took the 1 redirected point
    // p3 keeps its declined-offer heart card, plus 1 drawn (lost hp = 3 - 2)
    expect(s.hand("p3")).toHaveLength(2);
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
    const p3Offers = s.events().filter(
      (e) => e.t === "question-asked" && e.question.kind === "skill-offer" && e.question.to === "p3",
    );
    expect(p3Offers).toHaveLength(1);
  });

  it("dead redirect receiver draws nothing; their hand is cleaned up, not restocked", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.deflector, hand: ["heal:heart:3"] },
      { hp: 1, hand: ["dodge"] }, // receiver dies to the redirected point
    ]);
    const drawPileBefore = s.g.state.draw.length;
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card; declines the response window
    s.choose("p2", "yes"); // damage-redirect offer
    s.answer("p2", (o) => o.label === "card.heal");
    s.choose("p2", "p3"); // redirect the lethal point onto hp-1 p3
    // rescue window cycles from the dying player; all pass -> p3 dies
    expect(s.q().kind).toBe("rescue-window");
    s.pass("p3"); s.pass("p1"); s.pass("p2");
    expect(s.g.state.players[2]!.alive).toBe(false);
    // cleanup discarded p3's dodge, and the rider drew NOTHING for the corpse
    expect(s.hand("p3")).toHaveLength(0);
    expect(s.g.state.draw).toHaveLength(drawPileBefore); // draw pile untouched by the rider
    // nothing left circulation beyond the redirect discard and normal flow:
    // attack (after-play), heal (redirect cost), dodge (death cleanup)
    expect(s.g.state.discard.map((c) => c.defId).sort()).toEqual(["attack", "dodge", "heal"]);
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
  });
});
