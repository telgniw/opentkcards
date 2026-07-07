import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { DamageFrame } from "../src/damage.js";
import { buildRegistry, type ContentModule } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import type { PlayerId } from "../src/events.js";
import { bareGame } from "./helpers.js";

describe("damage pipeline", () => {
  it("applies damage and emits damage-applied + hp-changed", () => {
    const g = bareGame(["p1", "p2"]);
    g._push(new DamageFrame("p1", "p2", 2));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(2);
    const dmg = g.eventLog.find((e) => e.t === "damage-applied");
    expect(dmg).toMatchObject({ source: "p1", target: "p2", amount: 2 });
  });

  it("lethal damage kills, reveals role, discards hand, ends 2p game", () => {
    const g = bareGame(["p1", "p2"]);
    g.state.players[1]!.hand.push({
      instanceId: 1,
      defId: "fx-blank",
      suit: "spade",
      rank: 1,
    });
    g._push(new DamageFrame("p1", "p2", 4));
    g._pump();
    const p2 = g.state.players[1]!;
    expect(p2.alive).toBe(false);
    expect(p2.role?.revealed).toBe(true);
    expect(p2.hand).toHaveLength(0);
    expect(g.state.discard).toHaveLength(1); // dead player's card discarded
    expect(g.finished).toBe(true);
    expect(g.winners).toEqual(["p1"]);
    expect(g.pending).toBeNull();
    expect(
      g.eventLog.find((e) => e.t === "player-died"),
    ).toMatchObject({ player: "p2", role: "fx-agent" });
  });

  it("a death that leaves two alive does not end the game", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g.state.players[1]!.hp = 1;
    g._push(new DamageFrame("p1", "p2", 1));
    g._pump();
    expect(g.state.players[1]!.alive).toBe(false);
    expect(g.finished).toBe(false); // fx-mode ends at one survivor
  });

  it("zero-amount damage is a no-op that still completes", () => {
    const g = bareGame(["p1", "p2"]);
    g._push(new DamageFrame("p1", "p2", 0));
    g._pump();
    expect(g.state.players[1]!.hp).toBe(4);
    expect(g.eventLog.some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("damage to an already-dead target is a no-op", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g.state.players[2]!.alive = false;
    g._push(new DamageFrame("p1", "p3", 2));
    g._pump();
    expect(g.state.players[2]!.hp).toBe(4);
    expect(g.eventLog.some((e) => e.t === "damage-applied")).toBe(false);
  });

  it("stacked lethal frames end the game exactly once", () => {
    const g = bareGame(["p1", "p2", "p3"]);
    g._push(new DamageFrame("p1", "p3", 4));
    g._push(new DamageFrame("p1", "p2", 4)); // top of stack resolves first
    g._pump();
    expect(g.finished).toBe(true);
    expect(g.eventLog.filter((e) => e.t === "game-ended")).toHaveLength(1);
  });
});

describe("damage cause card", () => {
  it("before-damage triggers see the card that dealt the damage", () => {
    const seen: string[] = [];
    const local: ContentModule = {
      id: "loc-cause", version: "0.0.0",
      cards: [{
        id: "loc-hit", type: "basic", copies: [{ suit: "spade", rank: 9 }],
        targets: { count: 1 },
        resolve: (ctx, targets, card) => ctx.dealDamage(targets[0]!, 1, { card }),
      }],
      skills: [{
        id: "loc-witness", at: "before-damage-applied", forced: true,
        when: (ctx) => ctx.damage?.target === ctx.owner,
        effect: (ctx) => { seen.push(ctx.damage!.card?.defId ?? "none"); },
      }],
      characters: [
        { id: "loc-vanilla", maxHp: 4, skills: [] },
        { id: "loc-watcher", maxHp: 4, skills: ["loc-witness"] },
      ],
      modes: [{
        id: "loc-mode", seats: { min: 2, max: 2 }, setup: () => {},
        phases: [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
        onDeath: () => null,
      }],
    };
    // find a seed where "a" holds loc-hit in the opening hand
    let g: Game | null = null;
    for (let seed = 1; seed < 200; seed++) {
      const cand = Game.create({
        content: [local], mode: "loc-mode",
        players: [{ id: "a", character: "loc-vanilla" }, { id: "b", character: "loc-watcher" }],
        seed, startingHandSize: 1,
      });
      if (cand.viewFor("a").yourHand.some((c) => c.defId === "loc-hit")) { g = cand; break; }
    }
    expect(g).not.toBeNull();
    const q = g!.pending!;
    const opt = q.options.find((o) => o.id.startsWith("play:"))!;
    expect(opt).toBeDefined();
    g!.submit({ player: "a", questionId: q.id, optionId: opt.id });
    expect(seen).toEqual(["loc-hit"]);
  });

  it("damage without a cause card leaves the field undefined", () => {
    const seen: (string | undefined)[] = [];
    // Local module (not fixtures.ts): needs a before-damage witness skill
    // that records ctx.damage.card, distinct from loc-witness above.
    const local: ContentModule = {
      id: "loc-cause-bare",
      version: "0.0.0",
      skills: [{
        id: "loc-watch",
        at: "before-damage-applied",
        forced: true,
        when: (ctx) => ctx.damage !== undefined,
        effect: (ctx) => { seen.push(ctx.damage!.card?.defId); },
      }],
      characters: [
        { id: "loc-bare-vanilla", maxHp: 4, skills: [] },
        { id: "loc-bare-watcher", maxHp: 4, skills: ["loc-watch"] },
      ],
      modes: [{
        id: "loc-bare-mode", seats: { min: 2, max: 2 }, setup: () => {},
        phases: [], onDeath: () => null,
      }],
    };
    const registry = buildRegistry([local]);
    const state = initialState({
      players: [
        { id: "a", character: { id: "loc-bare-vanilla", maxHp: 4 } },
        { id: "b", character: { id: "loc-bare-watcher", maxHp: 4 } },
      ],
      draw: [],
      rng: seedRng(1),
    });
    const g = Game.forTest(state, registry, "loc-bare-mode");
    // drive a bare DamageFrame (no card) directly, same technique as
    // "damage pipeline" above; loc-watch (owned by "b") witnesses it
    g._push(new DamageFrame("a", "b", 1));
    g._pump();
    expect(seen).toEqual([undefined]);
  });
});

describe("damage redirect", () => {
  // loc-deflect: forced before-damage on its owner; moves the damage to the
  // first other alive player that is not the source, marking redirected.
  // loc-watch: forced before-damage witness recording its owner.
  // loc-tough: forced -1 to incoming damage (fx-tough shape).
  // characters: loc-vanilla (none), loc-mirror (deflect), loc-canary (watch),
  // loc-guard (tough), loc-tough-mirror (tough then deflect).
  const redirectModule: ContentModule = {
    id: "loc-redirect",
    version: "0.0.0",
    skills: [
      {
        id: "loc-deflect",
        at: "before-damage-applied",
        forced: true,
        when: (ctx) => ctx.damage?.target === ctx.owner,
        effect: (ctx) => {
          deflectedBy.push(ctx.owner);
          const other = ctx
            .alivePlayers()
            .find((p) => p !== ctx.owner && p !== ctx.damage!.source)!;
          ctx.damage!.target = other;
          ctx.damage!.redirected = { by: ctx.owner };
        },
      },
      {
        id: "loc-watch",
        at: "before-damage-applied",
        forced: true,
        when: (ctx) => ctx.damage?.target === ctx.owner,
        effect: (ctx) => {
          redirectWitness.push(ctx.owner);
        },
      },
      {
        id: "loc-tough",
        at: "before-damage-applied",
        forced: true,
        when: (ctx) =>
          ctx.damage !== undefined &&
          ctx.damage.target === ctx.owner &&
          ctx.damage.amount > 0,
        effect: (ctx) => {
          ctx.damage!.amount -= 1;
        },
      },
    ],
    characters: [
      { id: "loc-vanilla", maxHp: 4, skills: [] },
      { id: "loc-mirror", maxHp: 4, skills: ["loc-deflect"] },
      { id: "loc-canary", maxHp: 4, skills: ["loc-watch"] },
      { id: "loc-guard", maxHp: 4, skills: ["loc-tough"] },
      // skills-array order: the reducer fires before the deflect at one seam
      {
        id: "loc-tough-mirror",
        maxHp: 4,
        skills: ["loc-tough", "loc-deflect"],
      },
    ],
    modes: [
      {
        id: "loc-redirect-mode",
        seats: { min: 2, max: 8 },
        setup: () => {},
        phases: [],
        onDeath: () => null,
      },
    ],
  };
  let redirectWitness: PlayerId[] = [];
  let deflectedBy: PlayerId[] = [];

  function redirectGame(characters: Record<string, string>): Game {
    redirectWitness = [];
    deflectedBy = [];
    const registry = buildRegistry([redirectModule]);
    const state = initialState({
      players: Object.entries(characters).map(([id, character]) => ({
        id,
        character: { id: character, maxHp: 4 },
      })),
      draw: [],
      rng: seedRng(1),
    });
    return Game.forTest(state, registry, "loc-redirect-mode");
  }

  // The two seat orders reach c's skill through different mechanisms, and
  // both must fire it exactly once:
  // - c seated BEFORE the deflector b: c's skill was already dequeued (when()
  //   false, target still b) when b mutated the target, so only DamageFrame's
  //   explicit re-fire for the new target can reach it.
  // - c seated AFTER b: the queue pass that ran b's deflect reaches c next
  //   and c's when() reads the live payload — a free natural look. The
  //   re-fire then re-enumerates c and the once-per-skill dedup must swallow
  //   the second fire (this order double-fired before the dedup existed).
  it.each([
    { order: "c seated before the deflector", ids: ["a", "c", "b"] },
    { order: "c seated after the deflector", ids: ["a", "b", "c"] },
  ])(
    "re-fires before-damage for the new target exactly once ($order); damage lands there",
    ({ ids }) => {
      const chars: Record<string, string> = {
        a: "loc-vanilla",
        b: "loc-mirror",
        c: "loc-canary",
      };
      const seats: Record<string, string> = {};
      for (const id of ids) seats[id] = chars[id]!;
      const g = redirectGame(seats);
      g._push(new DamageFrame("a", "b", 1));
      g._pump();
      const byId = (id: string) => g.state.players.find((p) => p.id === id)!;
      expect(byId("b").hp).toBe(4); // b: deflected, undamaged
      expect(byId("c").hp).toBe(3); // c: took the redirected hit
      expect(redirectWitness).toEqual(["c"]);
      const dmg = g.eventLog.find((e) => e.t === "damage-applied");
      expect(dmg).toMatchObject({ source: "a", target: "c", amount: 1 });
    },
  );

  it("a skill that already fired via its natural look is not re-fired: reducer applies once", () => {
    // c (loc-tough) is seated AFTER the deflector b, so c's reducer gets its
    // natural look in the same queue pass that ran b's deflect (2 -> 1). The
    // redirect re-fire enumerates c again; without once-per-skill dedup the
    // reducer would run twice (1 -> 0) and the damage would fizzle.
    const g = redirectGame({
      a: "loc-vanilla",
      b: "loc-mirror",
      c: "loc-guard",
    });
    g._push(new DamageFrame("a", "b", 2));
    g._pump();
    const byId = (id: string) => g.state.players.find((p) => p.id === id)!;
    expect(byId("b").hp).toBe(4); // b: deflected, undamaged
    expect(byId("c").hp).toBe(3); // 2 redirected, reduced once: lands as 1, not 0
    const dmg = g.eventLog.find((e) => e.t === "damage-applied");
    expect(dmg).toMatchObject({ source: "a", target: "c", amount: 1 });
  });

  it("modifications stick to the damage event: a reduction before a redirect carries to the new target", () => {
    // b (loc-tough-mirror) is the OLD target; its skills-array order runs the
    // reducer first (2 -> 1), then the deflect moves the damage to c. The
    // ruling: amount modifications belong to the damage EVENT, not the
    // target — the reduction is never re-based when the damage moves, so c
    // takes exactly 1.
    const g = redirectGame({
      a: "loc-vanilla",
      b: "loc-tough-mirror",
      c: "loc-vanilla",
    });
    g._push(new DamageFrame("a", "b", 2));
    g._pump();
    const byId = (id: string) => g.state.players.find((p) => p.id === id)!;
    expect(byId("b").hp).toBe(4); // b: deflected, undamaged
    expect(byId("c").hp).toBe(3); // b's reduction carried: 2 -> 1 landed on c
    const dmg = g.eventLog.find((e) => e.t === "damage-applied");
    expect(dmg).toMatchObject({ source: "a", target: "c", amount: 1 });
  });

  it("a redirect cycle stops: each player's before stage fires at most once", () => {
    // b and c both mirror; a damages b; b deflects to c; c's deflect would
    // normally target b (alivePlayers().find(p != owner && p != source)
    // picks b when owner is c and source is a), but b is already visited so
    // the damage applies to b without re-asking b's before stage again.
    const g = redirectGame({
      a: "loc-vanilla",
      b: "loc-mirror",
      c: "loc-mirror",
    });
    g._push(new DamageFrame("a", "b", 1)); // would loop forever if unguarded
    g._pump(); // completing at all proves the cycle terminated
    expect(deflectedBy).toEqual(["b", "c"]); // each deflect ran exactly once
    const applied = g.eventLog.filter((e) => e.t === "damage-applied");
    expect(applied).toHaveLength(1); // damage landed exactly once
  });
});
