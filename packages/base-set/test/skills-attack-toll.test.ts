import { describe, expect, it } from "vitest";
import { scenario, rigDraw, type Scenario } from "./scenario.js";
import { CHARACTER } from "../src/ids.js";

// Thin wrapper mirroring judgment-skills.test.ts's rigJudgment: this file
// only ever needs "some red card" (to lock the target's dodge in scenario
// (d) below), never a specific one.
function rigRedJudgment(s: Scenario): void {
  rigDraw(s, (c) => c.suit === "heart" || c.suit === "diamond");
}

// Task 14: the idler's attack-toll — verified classic mechanic (FORCED).
// When the idler becomes the target of an attack, the ATTACKER chooses:
// discard one BASIC card (kind === "basic", from HAND), or the attack has no
// effect on the idler. With no basic hand cards the attack auto-voids — no
// hollow single-option question. See skills.ts's SKILL.attackToll.
//
// Placement note: this lives in its own file (mirroring
// skills-rescue-boost.test.ts, skills-lord-guard.test.ts,
// skills-attack-divert.test.ts) rather than judgment-skills.test.ts —
// attack-toll has no judgment/verdict machinery of its own; scenario (d)
// below is an INTERACTION pin against judgment-no-dodge, not a home for it.
describe("attack-toll (idler)", () => {
  it("(a) attacker pays a basic card: the attack proceeds — dodge window opens, damage lands undodged", () => {
    const s = scenario([
      { hand: ["attack", "dodge"] },
      { character: CHARACTER.idler, hand: [] },
    ]);
    s.play("p1", "attack", "p2");
    const payQ = s.q();
    expect(payQ.kind).toBe("choose"); // FORCED: straight to the pay/void pick, no skill-offer
    expect(payQ.to).toBe("p1"); // offered to the ATTACKER, not the idler
    expect(payQ.options.map((o) => o.id).sort()).toEqual(["pay", "void"]);
    s.choose("p1", "pay");
    const costQ = s.q();
    expect(costQ.kind).toBe("choose");
    expect(costQ.to).toBe("p1");
    // exact pick over his own BASIC hand cards only — the attack card itself
    // already left his hand at play time, so "dodge" is the sole option
    expect(costQ.options).toHaveLength(1);
    s.answer("p1", (o) => o.label === "card.dodge");
    expect(s.hand("p1")).toEqual([]); // the basic card left his hand
    const dodgeQ = s.q();
    expect(dodgeQ.kind).toBe("response-window"); // the attack proceeds normally
    expect(dodgeQ.to).toBe("p2");
    const before = s.hp("p2");
    s.pass("p2"); // no dodge in hand: the attack lands
    expect(s.hp("p2")).toBe(before - 1);
    expect(s.g.state.discard.some((c) => c.defId === "dodge")).toBe(true);
    expect(s.g.state.discard.some((c) => c.defId === "attack")).toBe(true);
  });

  it("(b) attacker refuses (void): no dodge window, no damage, the attack card still ends in discard", () => {
    const s = scenario([
      { hand: ["attack", "dodge"] },
      { character: CHARACTER.idler, hand: [] },
    ]);
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    const payQ = s.q();
    expect(payQ.kind).toBe("choose");
    expect(payQ.to).toBe("p1");
    s.choose("p1", "void");
    // straight back to p1's own play loop: no response-window ever opened
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
    expect(s.hp("p2")).toBe(before); // no damage at all
    expect(s.hand("p1")).toEqual(["dodge"]); // refusing costs nothing
    expect(s.g.state.discard.some((c) => c.defId === "attack")).toBe(true); // still discarded
    expect(s.events().some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("(c) attacker has NO basic hand cards: auto-void, no question at all", () => {
    const s = scenario([
      { hand: ["attack", "trick-negate"] },
      { character: CHARACTER.idler, hand: [] },
    ]);
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    // no choose window ever appears: straight back to p1's play loop
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
    expect(s.hp("p2")).toBe(before);
    expect(s.hand("p1")).toEqual(["trick-negate"]); // untouched: never asked, never spent
    expect(s.g.state.discard.some((c) => c.defId === "attack")).toBe(true);
  });

  // (d) interaction pin: judgment-no-dodge (horseman) vs attack-toll (idler),
  // both bound to on-card-targeted. Trigger order is clockwise from the
  // active player (the horseman/attacker first), so his judgment offer comes
  // before the toll. Drives the full sequence: accept judgment, red verdict
  // locks, then the toll fires; the attacker then refuses the toll, so the
  // attack voids anyway — a locked-but-voided attack. The lock never gets a
  // chance to matter (no dodge window would have opened either way), so
  // final state must be exactly as if neither skill existed except for the
  // attack and its cost being spent... except here he refuses, so nothing is
  // spent either.
  it("(d) horseman attacks the idler: judgment-no-dodge offers first, then the toll fires; a refused toll voids a locked attack", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack", "dodge"] },
      { character: CHARACTER.idler, hand: [] },
    ]);
    rigRedJudgment(s);
    const before = s.hp("p2");
    s.play("p1", "attack", "p2");
    const judgmentQ = s.q();
    expect(judgmentQ.kind).toBe("skill-offer"); // judgment-no-dodge, offered to the horseman
    expect(judgmentQ.to).toBe("p1");
    s.choose("p1", "yes"); // red verdict: locks p2's response to THIS attack
    const tollQ = s.q();
    expect(tollQ.kind).toBe("choose"); // attack-toll fires right after, FORCED
    expect(tollQ.to).toBe("p1");
    expect(tollQ.options.map((o) => o.id).sort()).toEqual(["pay", "void"]);
    s.choose("p1", "void");
    // sanity: the lock never got a chance to matter — no response-window
    // ever opened (voided before resolve), and no damage landed either
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
    expect(s.hp("p2")).toBe(before);
    expect(s.hand("p1")).toEqual(["dodge"]); // refusing costs nothing
    expect(s.g.state.discard.some((c) => c.defId === "attack")).toBe(true);
    expect(s.events().some((e) => e.t === "damage-applied")).toBe(false);
  });

  // (e) chain pin with attack-divert (T13's pinned single-firing-per-play
  // ruling): an attack diverted TO the idler does NOT fire the toll. The
  // toll's `when` reads the ORIGINAL captured targets (play.ts's
  // CardPlayFrame.retarget reassigns a NEW targets array rather than
  // mutating in place, specifically so an in-flight on-card-targeted firing
  // never sees a retarget mid-queue) — so the idler here gets no fresh
  // offer, straight to a dodge window instead.
  it("(e) an attack diverted onto the idler does not fire the toll: straight to her dodge window", () => {
    const s = scenario([
      { hand: ["attack", "dodge"] },
      { character: CHARACTER.diverter, hand: ["dodge"] },
      { character: CHARACTER.idler, hand: [] },
    ]);
    s.play("p1", "attack", "p2");
    expect(s.q().kind).toBe("skill-offer"); // attack-divert, offered to p2
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.dodge"); // her only card, spent to pay
    const targetQ = s.q();
    expect(targetQ.kind).toBe("choose");
    expect(targetQ.options.map((o) => o.id)).toEqual(["p3"]);
    s.choose("p2", "p3"); // retarget onto the idler
    const next = s.q();
    // the KEY pin: straight to a response-window for p3, never a toll
    // choose/skill-offer in between
    expect(next.kind).toBe("response-window");
    expect(next.to).toBe("p3");
    expect(next.context?.source).toBe("p1"); // still the ORIGINAL attacker
    expect(s.hand("p1")).toEqual(["dodge"]); // untouched: the toll never asked him anything
    const before = s.hp("p3");
    s.pass("p3");
    expect(s.hp("p3")).toBe(before - 1);
  });
});
