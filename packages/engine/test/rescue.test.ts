import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { DamageFrame } from "../src/damage.js";
import { buildRegistry, type ContentModule } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { bareGame } from "./helpers.js";

// spies for loc-witness; reset by rescueGame per test
let witnessed: { applied: boolean; targetAlive: boolean; logLen: number }[] =
  [];
let currentGame: Game | null = null;

const rescueModule: ContentModule = {
  id: "loc-rescue",
  version: "0.0.0",
  cards: [
    {
      id: "loc-tonic",
      kind: "basic",
      rescue: true,
      copies: [
        { suit: "heart", rank: 3 },
        { suit: "heart", rank: 4 },
        { suit: "heart", rank: 6 },
      ],
      targets: { count: 0 },
      playableWhen: () => false,
      // spy: a rescue play restores via the window itself and must never
      // invoke resolve — every rescue play in this file would crash if it did
      resolve: () => {
        throw new Error("loc-tonic resolve must not run");
      },
    },
  ],
  skills: [
    {
      // forced after-damage witness: pins that the after-damage seam runs
      // only after the rescue window resolved (RescueFrame sits above
      // DamageFrame), recording what it observes at fire time
      id: "loc-witness",
      triggers: [
        {
          at: "after-damage-applied",
          forced: true,
          when: (ctx) => ctx.damage !== undefined,
          effect: (ctx) => {
            witnessed.push({
              applied: ctx.damage!.applied,
              targetAlive: ctx.alivePlayers().includes(ctx.damage!.target),
              logLen: currentGame!.eventLog.length,
            });
          },
        },
      ],
    },
    {
      // T12 fixture: a pure StatModifiers rescue-boost, unconditional (no
      // gateRole) — doubles a same-faction contributor's rescue value from
      // 1 to 2. Pins the modifier hook itself (RescueFrame consults the
      // DYING player's own modifiers via damage.ts's rescueValue); base-set's
      // sovereign is the real consumer and additionally gates on a role.
      id: "loc-rescue-boost",
      modifiers: { rescueValueWithSameFaction: { bonus: 1 } },
    },
  ],
  characters: [
    { id: "loc-vanilla", maxHp: 4, skills: [], faction: "loc-faction" },
    { id: "loc-watcher", maxHp: 4, skills: ["loc-witness"], faction: "loc-faction" },
    { id: "loc-boosted", maxHp: 4, skills: ["loc-rescue-boost"], faction: "loc-faction" },
  ],
  modes: [
    {
      id: "loc-rescue-mode",
      seats: { min: 2, max: 8 },
      setup: () => {},
      phases: [],
      onDeath: () => null,
    },
  ],
};

function tonic(id: number, rank: number) {
  return { instanceId: id, defId: "loc-tonic", suit: "heart" as const, rank };
}

function rescueGame(ids: string[], characters?: string[]): Game {
  witnessed = [];
  const registry = buildRegistry([rescueModule]);
  const state = initialState({
    players: ids.map((id, i) => {
      const ch = registry.character(characters?.[i] ?? "loc-vanilla");
      return { id, character: { id: ch.id, maxHp: ch.maxHp, faction: ch.faction } };
    }),
    draw: [],
    rng: seedRng(1),
  });
  const g = Game.forTest(state, registry, "loc-rescue-mode");
  currentGame = g;
  return g;
}

describe("dying rescue window", () => {
  it("multi-point deficit needs multiple heals; saved player ends at 1 hp", () => {
    const g = rescueGame(["a", "b"]);
    const a = g.state.players[0]!;
    const b = g.state.players[1]!;
    a.hp = 1;
    b.hand.push(tonic(970, 3), tonic(971, 4));

    g._push(new DamageFrame("b", "a", 2));
    g._pump();

    // dying player a is asked first, in seat order starting at the dying
    // player; a holds no rescue cards, so passing is a's only option
    expect(g.pending?.kind).toBe("rescue-window");
    expect(g.pending?.to).toBe("a");
    let q = g.pending!;
    let pass = q.options.find((o) => o.action.type === "pass")!;
    g.submit({ player: "a", questionId: q.id, optionId: pass.id });

    // b is asked next; plays the first tonic, deficit still 1 (2 - 1)
    expect(g.pending?.kind).toBe("rescue-window");
    expect(g.pending?.to).toBe("b");
    q = g.pending!;
    let play = q.options.find(
      (o) => o.action.type === "respond-card" && o.action.card === 970,
    )!;
    g.submit({ player: "b", questionId: q.id, optionId: play.id });

    // deficit not yet cleared: b is re-asked (idx unchanged)
    expect(g.pending?.kind).toBe("rescue-window");
    expect(g.pending?.to).toBe("b");
    q = g.pending!;
    play = q.options.find(
      (o) => o.action.type === "respond-card" && o.action.card === 971,
    )!;
    g.submit({ player: "b", questionId: q.id, optionId: play.id });

    expect(g.pending).toBeNull();
    expect(a.alive).toBe(true);
    expect(a.hp).toBe(1);
    expect(g.eventLog.some((e) => e.t === "player-died")).toBe(false);
    expect(g.state.discard.map((c) => c.instanceId).sort()).toEqual([
      970, 971,
    ]);
    const hpChanges = g.eventLog.filter(
      (e) => e.t === "hp-changed" && e.player === "a",
    );
    // the lethal blow clamps to 0, then the save restores to 1
    expect(hpChanges.map((e) => (e as { hp: number }).hp)).toEqual([0, 1]);
  });

  it("a rescue contribution's value passes through the dying player's modifier hook: one boosted card covers a 2 deficit", () => {
    const g = rescueGame(["a", "b"], ["loc-boosted", "loc-vanilla"]);
    const a = g.state.players[0]!;
    const b = g.state.players[1]!;
    b.hand.push(tonic(975, 3));

    // same shape as the multi-point-deficit test above (hp 1, 2 damage, a
    // 2 deficit) but the dying player (a) carries loc-rescue-boost: b's
    // single heal is read as value 2 via damage.ts's rescueValue, so ONE
    // card — not two — covers the deficit.
    a.hp = 1;
    g._push(new DamageFrame("b", "a", 2));
    g._pump();

    expect(g.pending?.kind).toBe("rescue-window");
    expect(g.pending?.to).toBe("a");
    let q = g.pending!;
    const pass = q.options.find((o) => o.action.type === "pass")!;
    g.submit({ player: "a", questionId: q.id, optionId: pass.id });

    expect(g.pending?.to).toBe("b");
    q = g.pending!;
    const play = q.options.find(
      (o) => o.action.type === "respond-card" && o.action.card === 975,
    )!;
    g.submit({ player: "b", questionId: q.id, optionId: play.id });

    // saved by the ONE boosted card: no re-ask, window closes immediately
    expect(g.pending).toBeNull();
    expect(a.alive).toBe(true);
    expect(a.hp).toBe(1);
    expect(g.state.players[1]!.hand).toEqual([]); // exactly one card left b's hand
  });

  it("everyone passing means death, with on-death seam intact", () => {
    const g = rescueGame(["a", "b"]);
    const a = g.state.players[0]!;
    a.hp = 1;

    g._push(new DamageFrame("b", "a", 1));
    g._pump();

    expect(g.pending?.kind).toBe("rescue-window");
    expect(g.pending?.to).toBe("a");
    let q = g.pending!;
    let pass = q.options.find((o) => o.action.type === "pass")!;
    g.submit({ player: "a", questionId: q.id, optionId: pass.id });

    expect(g.pending?.kind).toBe("rescue-window");
    expect(g.pending?.to).toBe("b");
    q = g.pending!;
    pass = q.options.find((o) => o.action.type === "pass")!;
    g.submit({ player: "b", questionId: q.id, optionId: pass.id });

    expect(g.pending).toBeNull();
    expect(a.alive).toBe(false);
    expect(
      g.eventLog.find((e) => e.t === "player-died"),
    ).toMatchObject({ player: "a" });
  });

  it("after-damage triggers fire only after the rescue window resolves, on save and death paths", () => {
    // save path: b (watcher) rescues a; the witness must observe the outcome
    let g = rescueGame(["a", "b"], ["loc-vanilla", "loc-watcher"]);
    g.state.players[0]!.hp = 1;
    g.state.players[1]!.hand.push(tonic(970, 3));
    g._push(new DamageFrame("b", "a", 1));
    g._pump();
    expect(witnessed).toEqual([]); // seam has not fired while the window is open
    g.submit({ player: "a", questionId: g.pending!.id, optionId: "pass" });
    expect(witnessed).toEqual([]);
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "respond:970" });
    expect(witnessed).toHaveLength(1);
    // applied stays true through a save; the survivor is alive at the seam
    expect(witnessed[0]).toMatchObject({ applied: true, targetAlive: true });
    expect(g.eventLog.some((e) => e.t === "player-died")).toBe(false);

    // death path: everyone passes; the witness fires after the on-death seam
    g = rescueGame(["a", "b"], ["loc-vanilla", "loc-watcher"]);
    g.state.players[0]!.hp = 1;
    g._push(new DamageFrame("b", "a", 1));
    g._pump();
    g.submit({ player: "a", questionId: g.pending!.id, optionId: "pass" });
    expect(witnessed).toEqual([]);
    g.submit({ player: "b", questionId: g.pending!.id, optionId: "pass" });
    expect(witnessed).toHaveLength(1);
    expect(witnessed[0]).toMatchObject({ applied: true, targetAlive: false });
    // player-died was already in the log when the witness fired: the whole
    // death seam (declaration + deathrattles + cleanup) precedes after-damage
    const diedIdx = g.eventLog.findIndex((e) => e.t === "player-died");
    expect(diedIdx).toBeGreaterThanOrEqual(0);
    expect(diedIdx).toBeLessThan(witnessed[0]!.logLen);
  });

  it("responders cycle in seat order starting at the dying player, wrapping", () => {
    const g = rescueGame(["a", "b", "c", "d"]);
    const c = g.state.players[2]!;
    c.hp = 1;
    g._push(new DamageFrame(null, "c", 1));
    g._pump();
    const asked: string[] = [];
    while (g.pending) {
      asked.push(g.pending.to);
      g.submit({
        player: g.pending.to,
        questionId: g.pending.id,
        optionId: "pass",
      });
    }
    expect(asked).toEqual(["c", "d", "a", "b"]);
    expect(c.alive).toBe(false);
  });

  it("the dying player can rescue themselves; nobody else is asked", () => {
    const g = rescueGame(["a", "b"]);
    const a = g.state.players[0]!;
    a.hp = 1;
    a.hand.push(tonic(972, 6));
    g._push(new DamageFrame("b", "a", 1));
    g._pump();
    expect(g.pending?.to).toBe("a");
    g.submit({ player: "a", questionId: g.pending!.id, optionId: "respond:972" });
    expect(g.pending).toBeNull();
    expect(a.alive).toBe(true);
    expect(a.hp).toBe(1);
    // exactly one question was ever asked, and it went to the dying player
    const askedTo = g.eventLog.flatMap((e) =>
      e.t === "question-asked" ? [e.question.to] : [],
    );
    expect(askedTo).toEqual(["a"]);
  });

  it("a rescue play never invokes the card's resolve (which throws if called)", () => {
    const g = rescueGame(["a", "b"]);
    const a = g.state.players[0]!;
    a.hp = 1;
    g.state.players[1]!.hand.push(tonic(973, 4));
    g._push(new DamageFrame("b", "a", 1));
    g._pump();
    g.submit({ player: "a", questionId: g.pending!.id, optionId: "pass" });
    const result = g.submit({
      player: "b",
      questionId: g.pending!.id,
      optionId: "respond:973",
    });
    expect(result.ok).toBe(true); // loc-tonic's resolve throws; nothing threw
    expect(g.crashed).toBe(false);
    expect(a.alive).toBe(true);
    expect(a.hp).toBe(1);
  });

  it("without any rescue-capable def in the registry, death is immediate", () => {
    const g = bareGame(["a", "b"]);
    g.state.players[0]!.hp = 1;
    g._push(new DamageFrame(null, "a", 1));
    g._pump();
    expect(g.state.players[0]!.alive).toBe(false);
    expect(g.pending).toBeNull(); // no question ever asked
    expect(g.eventLog.some((e) => e.t === "question-asked")).toBe(false);
  });

  // A mid-window death of a responder (someone else drops to 0 while the
  // rescue window for the first dying player is open) is not exercised here:
  // in the current engine, damage is dealt one DamageFrame at a time and
  // nothing here can push a second lethal DamageFrame mid-rescue, so
  // constructing that scenario needs machinery this task does not add.
  // Left as a follow-up once content can deal damage from inside a response.
});
