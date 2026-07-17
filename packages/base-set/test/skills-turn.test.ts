import { describe, expect, it } from "vitest";
import { scenario } from "./scenario.js";
import { CHARACTER } from "../src/ids.js";

describe("unlimited-attack (berserker)", () => {
  it("plays three attacks in one play phase", () => {
    const s = scenario([
      { character: CHARACTER.berserker, hand: ["attack", "attack", "attack"] },
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.hp("p2")).toBe(1);
    expect(s.g.state.turn!.playPhaseUses["attack"]).toBe(3);
  });
});

describe("heal-on-damage-dealt (reaver)", () => {
  it("wounded reaver heals 1 after landing damage on an adjacent target", () => {
    const s = scenario([
      { character: CHARACTER.reaver, hand: ["attack"], hp: 2 },
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> 1 damage lands
    expect(s.hp("p1")).toBe(3); // healed 1 after dealing damage
  });

  it("does not fire at full hp", () => {
    const s = scenario([
      { character: CHARACTER.reaver, hand: ["attack"], hp: 4 },
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2");
    expect(s.hp("p1")).toBe(4); // already full: no heal offered or applied
  });

  it("does not fire when the reaver takes damage instead of dealing it", () => {
    const s = scenario([
      { hand: ["attack"] },
      { character: CHARACTER.reaver, hp: 2 },
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> reaver takes 1 damage
    expect(s.hp("p2")).toBe(1); // took the hit, no self-heal (not the source)
  });

  it("heals on a killing blow: after-damage fires past the death seam", () => {
    // 3 seats so the kill does not end the game (a game-ending blow clears
    // the stack and suppresses after-damage by accepted pump policy)
    const s = scenario([
      { character: CHARACTER.reaver, hand: ["attack"], hp: 2 },
      { hp: 1 },
      {},
    ]);
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge -> lethal
    // rescue cycles from the dying player in seat order; all pass -> death
    expect(s.q().kind).toBe("rescue-window");
    s.pass("p2"); s.pass("p3"); s.pass("p1");
    expect(s.g.state.players[1]!.alive).toBe(false);
    expect(s.hp("p1")).toBe(3); // classic ruling: the kill still heals 1
  });

  it("sweep: heals once per landed portion, source defaulting to the caster; capped at maxHp", () => {
    // 3-seat ring: both targets are adjacent to the reaver
    const s = scenario([
      { character: CHARACTER.reaver, hand: ["mass-attack-melee"], hp: 2 },
      {},
      {},
    ]);
    s.play("p1", "mass-attack-melee");
    // p2's portion: negate window all-passes; p2 declines the attack window;
    // the portion's damage fully resolves (heal included, forced: no
    // question) before p3's portion opens its negate window
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    s.pass("p2");
    expect(s.hp("p1")).toBe(3); // first landed portion healed 1
    // p3's portion, same shape
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    s.pass("p3");
    expect(s.hp("p1")).toBe(4); // 2 -> 4, exactly maxHp: no over-heal
    expect(s.hp("p2")).toBe(3);
    expect(s.hp("p3")).toBe(3);
  });
});

describe("draw-on-trick and unlimited-trick-range (artificer)", () => {
  it("offers the draw before the trick resolves; theft then succeeds at ring-distance 2", () => {
    const s = scenario([
      { character: CHARACTER.artificer, hand: ["card-theft"] },
      {},
      { hand: ["dodge"] },
      {},
    ]);
    // 4 seats: p3 sits at ring distance 2 from p1; unlimited-trick-range lifts
    // card-theft's normal range-1 filter
    s.play("p1", "card-theft", "p3");
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p1");
    s.choose("p1", "yes");
    expect(s.hand("p1")).toHaveLength(1); // the draw already happened
    // the draw landed BEFORE the trick resolves: next up is the negation
    // guard window, not the theft's own zone-pick question
    expect(s.q().kind).toBe("response-window");
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4");
    s.choose("p1", "hand");
    expect(s.hand("p1")).toHaveLength(2); // drawn card + stolen dodge
    expect(s.hand("p3")).toHaveLength(0);
  });

  it("the draw survives the trick being negated", () => {
    const s = scenario([
      { character: CHARACTER.artificer, hand: ["card-theft"] },
      { hand: ["trick-negate"] },
      { hand: ["dodge"] },
      {},
    ]);
    s.play("p1", "card-theft", "p3");
    s.choose("p1", "yes"); // draw-on-trick offer
    expect(s.hand("p1")).toHaveLength(1);
    s.pass("p1");
    s.respond("p2", "trick-negate"); // negates the theft
    // guard window over the negation itself: nobody contests it
    s.pass("p1"); s.pass("p2"); s.pass("p3"); s.pass("p4");
    expect(s.hand("p1")).toHaveLength(1); // draw stands; theft never happened
    expect(s.hand("p3")).toHaveLength(1); // dodge untouched
  });
});

describe("double-response (warlord)", () => {
  it("as duel TARGET: warlord needs only 1 attack per round, the opponent needs 2", () => {
    const s = scenario([
      { hand: ["duel", "attack:spade:3", "attack:club:3"] },
      { character: CHARACTER.warlord, hand: ["attack:spade:4"] },
    ]);
    s.play("p1", "duel", "p2");
    s.pass("p1"); s.pass("p2"); // no negation
    // round 1: p2 (warlord, target) answers; count is governed by p1's
    // (non-warlord) skill -> 1 is enough
    s.respond("p2", "attack");
    // round 2: flips to p1; count is now governed by p2's (warlord) skill -> 2
    s.respond("p1", "attack"); // 1 of 2 collected, re-asked
    s.respond("p1", "attack"); // 2 of 2: demand met
    // round 3: flips back to p2; count governed by p1 again -> 1, but p2 is
    // out of attacks
    s.pass("p2");
    expect(s.hp("p2")).toBe(3); // warlord maxHp 4, took the final round's hit
    expect(s.hp("p1")).toBe(4);
    expect(s.g.state.discard.filter((c) => c.defId === "attack")).toHaveLength(3);
  });

  it("as duel INITIATOR: the target needs 2 attacks per round", () => {
    const s = scenario([
      { character: CHARACTER.warlord, hand: ["duel"] },
      { hand: ["attack:spade:3", "attack:club:3"] },
    ]);
    s.play("p1", "duel", "p2");
    s.pass("p1"); s.pass("p2"); // no negation
    // round 1: p2 answers; count governed by p1's (warlord) skill -> 2
    s.respond("p2", "attack"); // 1 of 2 collected, re-asked
    s.respond("p2", "attack"); // 2 of 2: demand met
    // round 2: flips to p1 (warlord); count governed by p2's skill -> 1, but
    // p1 has no attack left (only played duel)
    s.pass("p1");
    expect(s.hp("p1")).toBe(3); // warlord took the hit this round
    expect(s.hp("p2")).toBe(4); // met the 2-attack demand, unhurt
    expect(s.g.state.discard.filter((c) => c.defId === "attack")).toHaveLength(2);
  });

  it("warlord's own attack demands two dodges: one dodge wasted means the hit lands", () => {
    const s = scenario([
      { character: CHARACTER.warlord, hand: ["attack:spade:3"] },
      { hand: ["dodge:heart:2"] },
    ]);
    s.play("p1", "attack", "p2");
    s.respond("p2", "dodge"); // 1 of 2 collected
    s.pass("p2"); // out of dodges: the collected one is wasted, hit lands
    expect(s.hp("p2")).toBe(3);
  });

  it("answering a mass-attack-melee portion needs only 1 attack (sweeps ignore double-response)", () => {
    const s = scenario([
      { hand: ["mass-attack-melee"] },
      { character: CHARACTER.warlord, hand: ["attack:spade:3"] },
    ]);
    s.play("p1", "mass-attack-melee");
    s.pass("p1"); s.pass("p2"); // negation guard for p2's portion
    s.respond("p2", "attack"); // a single attack answers the whole portion
    expect(s.hp("p2")).toBe(4); // unhurt: sweep windows default to count 1
    expect(s.g.state.discard.filter((c) => c.defId === "attack")).toHaveLength(1);
  });
});

describe("skip-discard (abstainer)", () => {
  it("no attack used: the offer arrives at discard-phase start and accepting skips it", () => {
    const s = scenario(
      [{ character: CHARACTER.abstainer, hp: 1 }, {}],
      { phases: "full" },
    );
    // draw phase: 2 cards, no question. play phase: pass immediately.
    s.pass("p1");
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p1");
    expect(s.q().options.map((o) => o.id).sort()).toEqual(["no", "yes"]);
    s.choose("p1", "yes");
    // hand (2 drawn cards) exceeds hp (1); without the skip this would have
    // opened a discard-to-limit question. Instead the turn moves straight on.
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p2");
  });

  it("using an attack forfeits the offer", () => {
    const s = scenario(
      [
        { character: CHARACTER.abstainer, hand: ["attack"], hp: 1 },
        {},
      ],
      { phases: "full" },
    );
    s.play("p1", "attack", "p2");
    s.pass("p2"); // decline dodge
    s.pass("p1"); // end play phase
    // no skill-offer: straight to the discard-to-limit body (hand > hp 1)
    expect(s.q().kind).toBe("discard-to-limit");
    expect(s.q().to).toBe("p1");
  });

  it("a reactive play (answering a duel round with an attack) also forfeits the offer", () => {
    const s = scenario(
      [
        { character: CHARACTER.abstainer, hand: ["duel", "attack:spade:3"], hp: 1 },
        { hand: ["attack:club:3"] },
      ],
      { phases: "full" },
    );
    // abstainer never proactively plays "attack"; it only initiates a duel
    s.play("p1", "duel", "p2");
    s.pass("p1"); s.pass("p2"); // no negation
    s.respond("p2", "attack"); // target answers first
    s.respond("p1", "attack"); // abstainer's REACTIVE attack play
    s.pass("p2"); // out of attacks: p2 takes the final round's hit
    s.pass("p1"); // end play phase
    // the reactive play counts toward plays-this-play-phase: no skip offer
    expect(s.q().kind).toBe("discard-to-limit");
    expect(s.q().to).toBe("p1");
  });
});

describe("distance-minus-one (horseman)", () => {
  it("a plain attack reaches a ring-distance-2 target", () => {
    const s = scenario([
      { character: CHARACTER.horseman, hand: ["attack"] },
      {},
      {},
      {},
    ]);
    s.play("p1", "attack", "p3"); // ring distance 2, reduced to 1
    s.choose("p1", "no"); // decline judgment-no-dodge (T7): not under test here
    s.pass("p3");
    expect(s.hp("p3")).toBe(3);
  });
});

describe("draw-raid (raider)", () => {
  it("raids two players: one blind hand card each, forfeiting the normal draw entirely", () => {
    const s = scenario(
      [
        { character: CHARACTER.raider },
        { hand: ["attack"] },
        { hand: ["dodge"] },
      ],
      { phases: "full" },
    );
    const drawBefore = s.g.state.draw.length;
    // the on-phase-start offer arrives before the draw phase's body runs
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p1");
    s.choose("p1", "yes");
    // first pick: both p2 and p3 carry hand cards, clockwise from the raider
    expect(s.q().kind).toBe("choose");
    expect(s.q().to).toBe("p1");
    expect(s.q().options.map((o) => o.id).sort()).toEqual(["p2", "p3"]);
    s.choose("p1", "p2");
    // second pick: p3 remains, alongside the stop affordance
    expect(s.q().kind).toBe("choose");
    expect(s.q().options.map((o) => o.id).sort()).toEqual(["p3", "stop"]);
    s.choose("p1", "p3");
    expect(s.hand("p1").sort()).toEqual(["attack", "dodge"]);
    expect(s.hand("p2")).toHaveLength(0);
    expect(s.hand("p3")).toHaveLength(0);
    expect(s.g.state.draw.length).toBe(drawBefore); // no normal draw happened
  });

  it("declined: the normal draw of 2 proceeds untouched", () => {
    const s = scenario(
      [
        { character: CHARACTER.raider },
        { hand: ["attack"] },
        { hand: ["dodge"] },
      ],
      { phases: "full" },
    );
    const drawBefore = s.g.state.draw.length;
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "no");
    expect(s.hand("p1")).toHaveLength(2); // drew 2, no raid
    expect(s.hand("p2")).toEqual(["attack"]);
    expect(s.hand("p3")).toEqual(["dodge"]);
    expect(s.g.state.draw.length).toBe(drawBefore - 2);
  });

  it("only hand-carrying players appear in the target menu", () => {
    const s = scenario(
      [
        { character: CHARACTER.raider },
        { hand: ["attack"] },
        {}, // empty hand: absent from the menu
        { hand: ["dodge"] },
      ],
      { phases: "full" },
    );
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "yes");
    expect(s.q().kind).toBe("choose");
    expect(s.q().options.map((o) => o.id).sort()).toEqual(["p2", "p4"]); // p3 excluded
  });

  it("exactly one valid target: raids just that one and still forfeits the draw", () => {
    const s = scenario(
      [
        { character: CHARACTER.raider },
        { hand: ["attack"] },
        {},
      ],
      { phases: "full" },
    );
    const drawBefore = s.g.state.draw.length;
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "yes");
    // mandatory first pick: no stop affordance offered here
    expect(s.q().options.map((o) => o.id)).toEqual(["p2"]);
    s.choose("p1", "p2");
    expect(s.hand("p1")).toEqual(["attack"]);
    expect(s.hand("p2")).toHaveLength(0);
    expect(s.g.state.draw.length).toBe(drawBefore); // still no normal draw
    // no second pick offered: the only candidate is already spent; turn moves on
    expect(s.q().kind).toBe("play-phase-action");
  });

  it("target menu rotates clockwise from the raider, not absolute seat order", () => {
    const s = scenario(
      [
        {}, // p1's own draw phase stocks p1's hand before the raider's turn
        { character: CHARACTER.raider },
        { hand: ["attack"] },
        { hand: ["dodge"] },
      ],
      { phases: "full" },
    );
    // p1's full turn: draw 2 (no question), pass the play phase, discard
    // phase ends silently (hand 2 <= hp 4)
    s.pass("p1");
    // p2's (raider's) draw phase: the offer, then the first pick
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p2");
    s.choose("p2", "yes");
    const pickQ = s.q();
    expect(pickQ.kind).toBe("choose");
    // clockwise from owner p2, owner dropped: p3, p4, p1 — NOT the
    // absolute-order p1, p3, p4
    expect(pickQ.options.map((o) => o.id)).toEqual(["p3", "p4", "p1"]);
  });

  it("no other player holds a hand card: the skill is never offered", () => {
    const s = scenario(
      [
        { character: CHARACTER.raider },
        {},
        {},
      ],
      { phases: "full" },
    );
    // the on-phase-start when-guard fails: normal draw runs silently
    expect(s.q().kind).toBe("play-phase-action");
    expect(s.q().to).toBe("p1");
    expect(s.hand("p1")).toHaveLength(2);
  });
});

describe("draw-plus-one (admiral)", () => {
  it("accepting the offer draws a third card in the draw phase", () => {
    const s = scenario([{ character: CHARACTER.admiral }, {}], { phases: "full" });
    const drawBefore = s.g.state.draw.length;
    // the on-phase-start offer arrives before the draw phase's body runs
    expect(s.q().kind).toBe("skill-offer");
    expect(s.q().to).toBe("p1");
    s.choose("p1", "yes");
    expect(s.hand("p1")).toHaveLength(3); // 1 bonus + the normal 2
    expect(s.g.state.draw.length).toBe(drawBefore - 3);
  });

  it("declining leaves the normal draw of 2 untouched", () => {
    const s = scenario([{ character: CHARACTER.admiral }, {}], { phases: "full" });
    const drawBefore = s.g.state.draw.length;
    expect(s.q().kind).toBe("skill-offer");
    s.choose("p1", "no");
    expect(s.hand("p1")).toHaveLength(2);
    expect(s.g.state.draw.length).toBe(drawBefore - 2);
  });

  // Composition note (not a test): no base-set character carries both
  // draw-raid (raider) and draw-plus-one (admiral) — but if one ever did,
  // would the raid's skip forfeit the bonus too? No. draw-raid's effect sets
  // ctx.phase!.skipped = true, which only suppresses the phase's BODY (see
  // turn.ts's PhaseFrame: `if (!this.payload!.skipped) this.body();` gates
  // the normal 2-draw run). It does NOT remove other skills from the SAME
  // on-phase-start firing: triggers.ts's TriggerQueueFrame walks one flat
  // queue of eligible skills (seat order, then that seat's skills-array
  // order) and offers each in turn regardless of what an earlier item in the
  // queue did to `phase.skipped`. draw-plus-one's effect is a bare
  // `ctx.draw(ctx.owner, 1)` — not conditioned on `phase.skipped` — so if it
  // were queued after an accepted draw-raid, it would still fire and still
  // draw. The naive assumption ("skip suppresses everything, so the bonus
  // is forfeit too") does NOT hold for this implementation; flagged here
  // per the composition note this test file is asked to carry.
});
