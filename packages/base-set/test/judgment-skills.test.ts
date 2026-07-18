import { describe, expect, it } from "vitest";
import { scenario, rigDraw, type Scenario } from "./scenario.js";
import { CHARACTER, SKILL } from "../src/ids.js";

// Thin wrapper over the generalized rig helper (scenario.ts): this file only
// ever needs "some red/black card", never a specific one.
function rigJudgment(s: Scenario, color: "red" | "black"): void {
  rigDraw(s, (c) =>
    color === "black" ? c.suit === "spade" || c.suit === "club" : c.suit === "heart" || c.suit === "diamond",
  );
}

describe("judgment-no-dodge (horseman)", () => {
  it("red verdict locks the target's dodge: no response window opens, damage lands directly", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack"] },
      { hand: ["dodge"] },
    ]);
    rigJudgment(s, "red");
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer"); // judgment-no-dodge, offered to the horseman
    s.choose("p1", "yes");
    // no response-window ever asked of p2: straight through to the next
    // play-phase question, proving the dodge window never opened at all
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.hp("p2")).toBe(before - 1);
    expect(s.hand("p2")).toContain("dodge"); // never got the chance to spend it
  });

  it("black verdict does not lock: the dodge window opens normally", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack"] },
      { hand: ["dodge"] },
    ]);
    rigJudgment(s, "black");
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "yes");
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
    s.respond("p2", "dodge");
    expect(s.hp("p2")).toBe(before); // dodged: no damage
  });

  it("declining the judgment offer leaves the dodge window untouched", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack"] },
      { hand: ["dodge"] },
    ]);
    rigJudgment(s, "red"); // would lock if accepted; irrelevant once declined
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "no");
    expect(s.q().kind).toBe("response-window");
    expect(s.q().to).toBe("p2");
  });

  it("serialization freeze: engine correctly asks the schemer to use replace-judgment without throwing", async () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack"] },
      { character: CHARACTER.schemer, hand: ["dodge", "heal:heart:3"] },
    ]);
    rigJudgment(s, "black");
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer"); // judgment-no-dodge
    s.choose("p1", "yes");
    expect(s.q().kind).toBe("skill-offer"); // replace-judgment
    expect(s.q().to).toBe("p2");
    
    // Call buildView to simulate the server emitting the view to the player
    const { buildView } = await import("../../engine/src/view.js");
    buildView(s.g.state, "p2", s.q());
  });

  // Rider 5(a): a real base-set scenario proving the schemer's
  // replace-judgment swap flows all the way into judgment-no-dodge's
  // verdict, now that a real producer exists.
  it("a schemer's replace-judgment swap flows into the verdict: black revealed, red hand card swapped in, the target is still locked out of dodging", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack"] },
      { hand: ["dodge"] },
      { character: CHARACTER.schemer, hand: ["heal:heart:3"] },
    ]);
    rigJudgment(s, "black");
    // the exact card that will be revealed and judged (rigJudgment/rigDraw
    // push it to the top of the draw pile; nothing else draws before it —
    // this scenario has no draw phase)
    const revealedCard = s.g.state.draw.at(-1)!;
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer"); // judgment-no-dodge, offered to the horseman
    s.choose("p1", "yes");
    expect(s.q().kind).toBe("skill-offer"); // replace-judgment, offered to the schemer
    expect(s.q().to).toBe("p3");
    s.choose("p3", "yes");
    const pickQ = s.q();
    expect(pickQ.kind).toBe("choose");
    // the pick names the card currently under judgment and whose it is
    // (rider 7: the 5th chooseOption context arg)
    expect(pickQ.context?.source).toBe("p1");
    // rider 6 (T7 review): the card half of that same context arg, not just
    // the source half above
    expect(pickQ.context?.card).toEqual(revealedCard);
    s.answer("p3", (o) => o.label === "card.heal");
    // the swapped-in RED heal reads red in the verdict: still no response
    // window for p2, proving the swap — not the originally black card —
    // reached judgment-no-dodge's onVerdict
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.hp("p2")).toBe(before - 1);
    expect(s.hand("p3")).toHaveLength(0); // the heal left for resolution, then discard
    expect(s.g.state.discard.some((c) => c.defId === "heal")).toBe(true);
  });



  // Pin: no base-set character carries both judgment-no-dodge and
  // double-response, so this combines them on a test-only character to lock
  // the ruling — a locked target gets NO window at all, meaning the
  // warlord-style double-dodge demand never even gets a chance to apply.
  it("double-response is moot when locked: a locked target never sees a window, single- or double-demand alike", () => {
    const s = scenario(
      [
        { character: "test-horse-lord", hand: ["attack"] },
        { hand: ["dodge", "dodge"] },
      ],
      { extraCharacters: [{ id: "test-horse-lord", maxHp: 4, skills: [SKILL.judgmentNoDodge, SKILL.doubleResponse], faction: "test" }] },
    );
    rigJudgment(s, "red");
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "yes");
    // no response-window at all, despite the attacker's double-response:
    // there is no demand left to double
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.hp("p2")).toBe(before - 1);
    expect(s.hand("p2")).toEqual(["dodge", "dodge"]); // both untouched
  });

  // T7 review rider: a before-card-played trigger (black-guard armor) can
  // void the very play judgment-no-dodge is bound to before on-card-targeted
  // even runs (play.ts fires on-card-targeted unconditionally). Its own
  // `when` already guards ctx.inResolution for exactly this case (skills.ts)
  // — this pins that the guard holds against a REAL base-set voider, not
  // just the engine-level contract (the reachable-today gap).
  it("a spade attack voided by black-guard armor before it resolves: judgment-no-dodge never fires at all (its own inResolution guard)", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack:spade:5"] },
      { equipment: ["armor-black-guard"] },
    ]);
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    // black-guard's before-card-played voided the attack outright: no
    // on-card-targeted skill-offer follows at all — straight back to p1's
    // own play loop
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
    expect(s.hp("p2")).toBe(before); // never took damage; nothing to dodge either
  });
});

describe("judged-retaliation (avenger)", () => {
  it("non-heart verdict, source with 2+ hand cards picks discard-two: both leave the source's hand to discard", () => {
    const s = scenario([
      { hand: ["attack", "heal:heart:3", "dodge"] },
      { character: CHARACTER.avenger },
    ]);
    rigDraw(s, (c) => c.suit === "spade");
    s.play("p1", "attack", "p2");
    s.pass("p2"); // no dodge card; declines the response window -> damage lands
    expect(s.q().kind).toBe("skill-offer"); // judged-retaliation, offered to the avenger
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    const branchQ = s.q();
    expect(branchQ.kind).toBe("choose");
    expect(branchQ.to).toBe("p1"); // the choice belongs to the SOURCE, not the avenger
    expect(branchQ.options.map((o) => o.id).sort()).toEqual(["damage", "discard"]);
    s.choose("p1", "discard");
    expect(s.q().kind).toBe("choose");
    s.answer("p1", (o) => o.label === "card.heal");
    expect(s.q().kind).toBe("choose");
    s.answer("p1", (o) => o.label === "card.dodge");
    expect(s.hand("p1")).toEqual([]);
    expect(s.g.state.discard.some((c) => c.defId === "heal")).toBe(true);
    expect(s.g.state.discard.some((c) => c.defId === "dodge")).toBe(true);
  });

  it("non-heart verdict, source picks the damage option: takes 1 damage sourced FROM the avenger", () => {
    const s = scenario([
      { hand: ["attack", "heal:heart:3", "dodge"] },
      { character: CHARACTER.avenger },
    ]);
    rigDraw(s, (c) => c.suit === "spade");
    const before = s.hp("p1");
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    expect(s.q().kind).toBe("choose");
    s.choose("p1", "damage");
    expect(s.hp("p1")).toBe(before - 1);
    expect(s.hand("p1")).toEqual(["heal", "dodge"]); // untouched: the damage branch spends no cards
    const dmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(dmg).toMatchObject({ source: "p2", target: "p1", amount: 1 });
    expect(s.q().kind).toBe("play-phase-action"); // back to p1's play loop
  });

  it("heart verdict: no choice window at all", () => {
    const s = scenario([{ hand: ["attack"] }, { character: CHARACTER.avenger }]);
    rigDraw(s, (c) => c.suit === "heart");
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    // straight through: no choose window ever opened for p1
    expect(s.q().kind).toBe("play-phase-action");
  });

  it("source with fewer than two hand cards: the choice is forced to the damage branch (no discard option offered)", () => {
    const s = scenario([{ hand: ["attack"] }, { character: CHARACTER.avenger }]);
    rigDraw(s, (c) => c.suit === "spade");
    const before = s.hp("p1");
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    const q = s.q();
    expect(q.kind).toBe("choose");
    expect(q.options.map((o) => o.id)).toEqual(["damage"]); // discard never offered
    s.choose("p1", "damage");
    expect(s.hp("p1")).toBe(before - 1);
  });

  it("the retaliation damage rides the normal damage pipeline: it can lethal the source into a rescue window", () => {
    const s = scenario([
      { hand: ["attack", "heal:heart:3", "dodge"], hp: 1 },
      { character: CHARACTER.avenger },
    ]);
    rigDraw(s, (c) => c.suit === "spade");
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p2", "yes");
    expect(s.q().kind).toBe("choose");
    s.choose("p1", "damage"); // 1 damage from hp 1 -> 0: lethal without a save
    const rescueQ = s.q();
    expect(rescueQ.kind).toBe("rescue-window"); // the normal pipeline's rescue seam opened
    expect(rescueQ.to).toBe("p1");
    s.respond("p1", "heal");
    expect(s.hp("p1")).toBe(1); // saved
  });

  // Sourceless damage (damage.source === null) has no path through any
  // base-set card today — every dealDamage call here supplies an explicit
  // source (the attacker, the duel opponent) or defaults to ctx.self, which
  // is always a real player, never null. The guard in judged-retaliation's
  // `when` (ctx.damage.source !== null) is therefore currently unreachable
  // through base-set content alone, exactly like claim-judgment's own
  // documented unreachable-until-a-broader-producer note in src/skills.ts
  // (not "above" — that note lives in the SKILL.claimJudgment block, not
  // this test file) — recorded here rather than exercised by a scenario,
  // since none exists to write.
});
