import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { DamageFrame } from "../src/damage.js";
import { fireTriggers } from "../src/triggers.js";
import { buildRegistry, type ContentModule } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { bareGame } from "./helpers.js";
import { fixtures } from "./fixtures.js";

function realGame(chars: Record<string, string>, seed = 1) {
  return Game.create({
    content: [fixtures],
    mode: "fx-mode",
    players: Object.entries(chars).map(([id, character]) => ({
      id,
      character,
    })),
    seed,
  });
}

describe("triggers", () => {
  it("forced skill fires automatically and modifies damage", () => {
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-bear"]);
    g._push(new DamageFrame("p1", "p2", 2));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(3); // 2 damage - 1 tough = 1
  });

  it("forced skill can reduce damage to zero (no damage-applied event)", () => {
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-bear"]);
    g._push(new DamageFrame("p1", "p2", 1));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(4);
    expect(g.eventLog.some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("optional skill asks its owner and only fires on yes", () => {
    const g = realGame({ p1: "fx-vanilla", p2: "fx-owl", p3: "fx-vanilla" });
    // p1 plays any playable card; after-card-played should ask p2 (fx-alert)
    const q = g.pending!;
    // avoid options targeting p2: killing the owl would remove the very
    // skill-offer this test asserts (fx-bolt made that reachable at seed 1)
    const play = q.options.find(
      (o) => o.action.type === "play-card" && !o.action.targets.includes("p2"),
    );
    expect(play).toBeDefined(); // fail loudly instead of passing vacuously
    g.submit({ player: "p1", questionId: q.id, optionId: play!.id });
    // drain any response windows or choose questions the card opened
    while (
      g.pending &&
      (g.pending.kind === "response-window" || g.pending.kind === "choose")
    ) {
      const rq = g.pending;
      const pass = rq.options.find((o) => o.action.type === "pass");
      g.submit({
        player: rq.to,
        questionId: rq.id,
        optionId: (pass ?? rq.options[0]!).id,
      });
    }
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p2");
    const before = g.state.players[1]!.hand.length;
    g.submit({
      player: "p2",
      questionId: g.pending!.id,
      optionId: g.pending!.options.find(
        (o) => o.action.type === "choose" && o.action.value === "yes",
      )!.id,
    });
    expect(g.state.players[1]!.hand.length).toBe(before + 1);
  });

  it("two skill-offers from one seam arrive in seat order; no is a no-op", () => {
    const g = bareGame(["p1", "p2", "p3"], ["fx-owl", "fx-owl", "fx-vanilla"]);
    fireTriggers(g, "after-card-played", {
      playedCard: {
        player: "p3",
        card: { instanceId: 99, defId: "fx-blank", suit: "spade", rank: 1 },
        targets: [],
      },
    });
    g._pump();
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p1"); // no turn yet: seat order from seat 0
    const handBefore = g.state.players[0]!.hand.length;
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: "no" });
    expect(g.state.players[0]!.hand.length).toBe(handBefore); // declined = no-op
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p2"); // queue continues in seat order
  });

  // T7 pin: on-card-targeted follows the SAME clockwise-from-active rule as
  // every other seam — matters once later base-set characters (diverter,
  // idler) stack more than one on-card-targeted producer against each other.
  it("on-card-targeted: two eligible skills also fire in seat order", () => {
    const g = bareGame(["p1", "p2", "p3"], ["fx-witness", "fx-witness", "fx-vanilla"]);
    fireTriggers(g, "on-card-targeted", {
      playedCard: {
        player: "p3",
        card: { instanceId: 99, defId: "fx-blank", suit: "spade", rank: 1 },
        targets: ["p1", "p2"],
      },
    });
    g._pump();
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p1"); // no turn yet: seat order from seat 0
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: "no" });
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe("p2"); // queue continues in seat order
  });

  it("deathrattle fires with the owner's zones intact; cleanup runs after", () => {
    const g = bareGame(
      ["p1", "p2", "p3"],
      ["fx-vanilla", "fx-martyr", "fx-vanilla"],
    );
    for (let i = 1; i <= 4; i++)
      g.state.draw.push({
        instanceId: i,
        defId: "fx-blank",
        suit: "spade",
        rank: i,
      });
    // the martyr holds a card: fx-legacy's gift is conditional on seeing it
    g.state.players[1]!.hand.push({
      instanceId: 99,
      defId: "fx-blank",
      suit: "heart",
      rank: 1,
    });
    g._push(new DamageFrame("p1", "p2", 3)); // martyr maxHp 3: lethal
    g._pump();
    expect(g.state.players[1]!.alive).toBe(false);
    expect(g.state.players[0]!.hand).toHaveLength(1); // parting gift
    expect(g.state.players[2]!.hand).toHaveLength(1);
    // cleanup still happened, after the seam
    expect(g.state.players[1]!.hand).toHaveLength(0);
    expect(g.state.discard.some((c) => c.instanceId === 99)).toBe(true);
  });
});

describe("equipment-granted triggers", () => {
  it("enqueues the granted skill while equipped; a later seam skips it once the card left", () => {
    const g = bareGame(["p1", "p2"]);
    const wearer = g.state.players[0]!;
    wearer.equipment.push({ instanceId: 950, defId: "fx-plate", suit: "club", rank: 2 });
    g._push(new DamageFrame(null, wearer.id, 2));
    g._pump();
    expect(wearer.hp).toBe(3); // fx-tough (granted) reduced 2 to 1
    // remove the armor; the next seam's fireTriggers scan no longer finds it
    wearer.equipment.pop();
    g.state.discard.push({ instanceId: 950, defId: "fx-plate", suit: "club", rank: 2 });
    g._push(new DamageFrame(null, wearer.id, 2));
    g._pump();
    expect(wearer.hp).toBe(1);
  });

  it("stacks with a sheet copy of the same skill: bear wearing plate reduces by 2", () => {
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-bear"]);
    const bear = g.state.players[1]!;
    bear.equipment.push({ instanceId: 951, defId: "fx-plate", suit: "club", rank: 2 });
    g._push(new DamageFrame("p1", "p2", 3));
    g._pump();
    // sheet fx-tough fires first (3 -> 2), then the granted copy (2 -> 1)
    expect(bear.hp).toBe(3);
  });
});

// Local module (not fixtures.ts): needs an optional skill granted by
// equipment, distinct from fx-tough's forced/before-damage shape.
const fizzleModule: ContentModule = {
  id: "fizz",
  version: "0.0.1",
  cards: [
    {
      id: "fizz-armor",
      kind: "equipment",
      slot: "armor",
      copies: [{ suit: "club", rank: 2 }],
      targets: { count: 0 },
      resolve: (ctx, _t, card) => ctx.equip(card),
      grantsSkill: "fizz-guard",
    },
    {
      id: "fizz-blank",
      kind: "basic",
      copies: [{ suit: "spade", rank: 1 }],
      targets: { count: 0 },
      playableWhen: () => false,
      resolve: () => {},
    },
  ],
  skills: [
    {
      id: "fizz-guard", // optional: after any damage resolves, owner may draw 1
      triggers: [
        {
          at: "after-damage-applied",
          forced: false,
          when: (ctx) => ctx.damage !== undefined,
          effect: (ctx) => ctx.draw(ctx.owner, 1),
        },
      ],
    },
    {
      // forced, same seam as fizz-guard: discards the wearer's armor. The
      // armor's instanceId is pinned by the test (ctx has no equipment
      // reader yet); character skills queue before equipment-granted ones,
      // so this runs first and the granted item must fizzle at dequeue.
      id: "fizz-shed",
      triggers: [
        {
          at: "after-damage-applied",
          forced: true,
          when: (ctx) => ctx.damage !== undefined && ctx.damage.target === ctx.owner,
          effect: (ctx) =>
            ctx.moveCards(
              [901],
              { zone: "equipment", owner: ctx.owner },
              { zone: "discard" },
              "shed",
            ),
        },
      ],
    },
  ],
  characters: [
    { id: "fizz-vanilla", maxHp: 4, skills: [], faction: "fizz-faction" },
    { id: "fizz-shedder", maxHp: 4, skills: ["fizz-shed"], faction: "fizz-faction" },
  ],
  modes: [
    {
      id: "fizz-mode",
      seats: { min: 2, max: 2 },
      setup: () => {},
      phases: [],
      onDeath: () => null,
    },
  ],
};

function fizzleGame(charA = "fizz-vanilla"): Game {
  const registry = buildRegistry([fizzleModule]);
  const state = initialState({
    players: [
      { id: "a", character: { id: charA, maxHp: 4, faction: "fizz-faction" } },
      { id: "b", character: { id: "fizz-vanilla", maxHp: 4, faction: "fizz-faction" } },
    ],
    draw: [{ instanceId: 500, defId: "fizz-blank", suit: "spade", rank: 1 }],
    rng: seedRng(1),
  });
  return Game.forTest(state, registry, "fizz-mode");
}

describe("equipment-granted triggers - fizzle when the granting card leaves", () => {
  it("dequeue path: a forced sheet skill sheds the armor at the same seam; the offer never appears", () => {
    const g = fizzleGame("fizz-shedder");
    const wearer = g.state.players[0]!;
    wearer.equipment.push({ instanceId: 901, defId: "fizz-armor", suit: "club", rank: 2 });
    const handBefore = wearer.hand.length;
    g._push(new DamageFrame(null, wearer.id, 1));
    g._pump();
    // fizz-shed (sheet, forced) ran first and discarded the armor, so the
    // queued fizz-guard item fizzled at dequeue: no skill-offer question
    expect(g.state.discard.some((c) => c.instanceId === 901)).toBe(true);
    expect(g.pending).toBeNull();
    expect(wearer.hand.length).toBe(handBefore); // effect never ran
  });

  it("answered path: optional granted skill fizzles when its armor leaves before the answer resolves", () => {
    const g = fizzleGame();
    const wearer = g.state.players[0]!;
    wearer.equipment.push({ instanceId: 900, defId: "fizz-armor", suit: "club", rank: 2 });
    g._push(new DamageFrame(null, wearer.id, 1));
    g._pump();
    expect(g.pending?.kind).toBe("skill-offer");
    expect(g.pending?.to).toBe(wearer.id);
    const handBefore = wearer.hand.length;
    // direct state surgery: no in-game flow can currently mutate state
    // between an offer and its answer (submit is the sole entry point), so
    // this reaches the answered-path guard artificially, purely to cover
    // that forward-compatible defense
    wearer.equipment.pop();
    g.state.discard.push({ instanceId: 900, defId: "fizz-armor", suit: "club", rank: 2 });
    const q = g.pending!;
    const yes = q.options.find(
      (o) => o.action.type === "choose" && o.action.value === "yes",
    )!;
    const result = g.submit({ player: wearer.id, questionId: q.id, optionId: yes.id });
    expect(result.ok).toBe(true);
    expect(wearer.hand.length).toBe(handBefore); // fizzled: no draw happened
    expect(g.pending).toBeNull(); // queue drained cleanly, no crash
  });
});
