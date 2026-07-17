import { describe, expect, it } from "vitest";
import type { CardInstance } from "@opencards/engine";
import { scenario, Scenario } from "./scenario.js";
import { CHARACTER, SKILL } from "../src/ids.js";

// Direct state surgery on the seeded draw pile, mirroring the established
// engine-test pattern (e.g. engine/test/judgment.test.ts pushes a specific
// card to the top of state.draw before pumping a JudgmentFrame). Unlike
// those bare-engine tests, a Scenario's Game is built via Game.create, which
// DOES enforce card-conservation invariants — so this REORDERS an existing
// deck card to the top (last element; JudgmentFrame reveals draw[length-1])
// rather than fabricating a new one, which would trip the "extra card"
// invariant on the next emit.
function rigJudgment(s: Scenario, color: "red" | "black"): void {
  const idx = s.g.state.draw.findIndex((c: CardInstance) =>
    color === "black" ? c.suit === "spade" || c.suit === "club" : c.suit === "heart" || c.suit === "diamond",
  );
  if (idx < 0) throw new Error(`rigJudgment: no ${color} card left in the draw pile`);
  const [card] = s.g.state.draw.splice(idx, 1);
  s.g.state.draw.push(card!);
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
});
