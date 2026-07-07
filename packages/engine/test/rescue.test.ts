import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { DamageFrame } from "../src/damage.js";
import { buildRegistry, type ContentModule } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { bareGame } from "./helpers.js";

const rescueModule: ContentModule = {
  id: "loc-rescue",
  version: "0.0.0",
  cards: [
    {
      id: "loc-tonic",
      type: "basic",
      rescue: true,
      copies: [
        { suit: "heart", rank: 3 },
        { suit: "heart", rank: 4 },
        { suit: "heart", rank: 6 },
      ],
      targets: { count: 0 },
      playableWhen: () => false,
      resolve: () => {},
    },
  ],
  characters: [{ id: "loc-vanilla", maxHp: 4, skills: [] }],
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

function rescueGame(ids: string[]): Game {
  const registry = buildRegistry([rescueModule]);
  const state = initialState({
    players: ids.map((id) => ({
      id,
      character: { id: "loc-vanilla", maxHp: 4 },
    })),
    draw: [],
    rng: seedRng(1),
  });
  return Game.forTest(state, registry, "loc-rescue-mode");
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
