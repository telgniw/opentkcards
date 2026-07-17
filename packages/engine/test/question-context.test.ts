import { describe, expect, it } from "vitest";
import { bareGame } from "./helpers.js";
import { ResponseWindowFrame, ChooseFrame } from "../src/respond.js";
import type { CardInstance, GameEvent } from "../src/events.js";
import { DamageFrame } from "../src/damage.js";
import { DiscardToLimitFrame } from "../src/turn.js";
import { fireTriggers } from "../src/triggers.js";
import { Game } from "../src/game.js";
import { buildRegistry, type ContentModule } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";

const inst = (instanceId: number, defId: string): CardInstance => ({
  instanceId,
  defId,
  suit: "spade",
  rank: 5,
});

describe("response-window context", () => {
  it("carries content context plus engine-computed needed, shrinking per contribution", () => {
    const g = bareGame(["a", "b"]);
    g.state.players[1]!.hand.push(inst(101, "fx-shield"), inst(102, "fx-shield"));
    const subject = inst(50, "fx-zap");
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: (c) => c.defId === "fx-shield",
          count: 2,
          prompt: "q.respond-shield",
          context: { card: subject, source: "a", targets: ["b"] },
          onPlayed: () => {},
          onAllDeclined: () => {},
        },
        "test",
      ),
    );
    g._pump();
    const q1 = g.pending!;
    expect(q1.kind).toBe("response-window");
    expect(q1.context).toEqual({ card: subject, source: "a", targets: ["b"], needed: 2 });
    expect(g.submit({ player: "b", questionId: q1.id, optionId: "respond:101" }).ok).toBe(true);
    expect(g.pending!.context?.needed).toBe(1);
  });

  it("a context-less window still reports needed", () => {
    const g = bareGame(["a", "b"]);
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: () => false,
          prompt: "q.x",
          onPlayed: () => {},
          onAllDeclined: () => {},
        },
        "test",
      ),
    );
    g._pump();
    expect(g.pending!.context).toEqual({ needed: 1 });
  });

  it("the view clones context: mutating it cannot reach the engine's question", () => {
    const g = bareGame(["a", "b"]);
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: () => false,
          prompt: "q.x",
          context: { targets: ["b"] },
          onPlayed: () => {},
          onAllDeclined: () => {},
        },
        "test",
      ),
    );
    g._pump();
    const view = g.viewFor("b");
    view.pending!.question!.context!.targets!.push("a");
    expect(g.pending!.context!.targets).toEqual(["b"]);
  });

  it("freezes the context on the question-asked event so the event log can't be tampered with", () => {
    const g = bareGame(["a", "b"]);
    const subject = inst(50, "fx-zap");
    g._push(
      new ResponseWindowFrame(
        {
          responders: ["b"],
          accept: (c) => c.defId === "fx-shield",
          count: 2,
          prompt: "q.respond-shield",
          context: { card: subject, source: "a", targets: ["b"] },
          onPlayed: () => {},
          onAllDeclined: () => {},
        },
        "test",
      ),
    );
    g._pump();
    const ev = g.eventLog.find(
      (e): e is Extract<GameEvent, { t: "question-asked" }> =>
        e.t === "question-asked",
    );
    expect(ev).toBeDefined();
    expect(() => {
      (ev!.question.context as Record<string, unknown>).source = "tampered";
    }).toThrow(TypeError);
    expect(() =>
      (ev!.question.context!.targets as string[]).push("x"),
    ).toThrow(TypeError);
  });
});

describe("choose context", () => {
  it("chooseOption forwards context to the question", () => {
    const g = bareGame(["a", "b"]);
    g._push(
      new ChooseFrame(
        "a",
        "q.pick",
        [
          { id: "x", label: "opt.x" },
          { id: "y", label: "opt.y" },
        ],
        () => {},
        "test",
        { targets: ["b"], amount: 2 },
      ),
    );
    g._pump();
    expect(g.pending!.context).toEqual({ targets: ["b"], amount: 2 });
  });
});

// local content: a rescue card and an optional before-damage skill, so the
// rescue window opens and a damage-payload skill offer can be observed
const qcModule: ContentModule = {
  id: "qc",
  version: "0.0.0",
  cards: [
    {
      id: "qc-tonic",
      kind: "basic",
      rescue: true,
      copies: [{ suit: "heart", rank: 3 }],
      targets: { count: 0 },
      playableWhen: () => false,
      resolve: () => {},
    },
  ],
  skills: [
    {
      id: "qc-parry",
      triggers: [
        {
          at: "before-damage-applied",
          forced: false,
          when: (ctx) => ctx.damage !== undefined && ctx.damage.target === ctx.owner,
          effect: () => {},
        },
      ],
    },
  ],
  characters: [
    { id: "qc-vanilla", maxHp: 4, skills: [], faction: "qc-faction" },
    { id: "qc-fencer", maxHp: 4, skills: ["qc-parry"], faction: "qc-faction" },
  ],
  modes: [
    {
      id: "qc-mode",
      seats: { min: 2, max: 8 },
      setup: () => {},
      phases: [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
      onDeath: (ctx) => {
        const alive = ctx.state.players.filter((p) => p.alive);
        return alive.length === 1 ? { winners: [alive[0]!.id] } : null;
      },
    },
  ],
};

function qcGame(chars: string[]): Game {
  const registry = buildRegistry([qcModule]);
  const state = initialState({
    players: chars.map((ch, i) => ({
      id: `p${i + 1}`,
      character: { id: ch, maxHp: 4, faction: "qc-faction" },
    })),
    draw: [],
    rng: seedRng(1),
  });
  return Game.forTest(state, registry, "qc-mode");
}

describe("rescue-window context", () => {
  it("names the killing card, killer, dying player, deficit, and via", () => {
    const g = qcGame(["qc-vanilla", "qc-vanilla", "qc-vanilla"]);
    const weapon = inst(70, "qc-bolt");
    const frame = new DamageFrame("p1", "p2", 4, weapon);
    frame.damage.redirected = { by: "p3" }; // as a deflector-style skill would set
    g._push(frame);
    g._pump();
    const q = g.pending!;
    expect(q.kind).toBe("rescue-window");
    expect(q.to).toBe("p2");
    expect(q.context).toEqual({
      card: weapon,
      source: "p1",
      targets: ["p2"],
      needed: 1,
      via: "p3",
    });
  });

  it("needed tracks the remaining deficit across rescue plays", () => {
    const g = qcGame(["qc-vanilla", "qc-vanilla", "qc-vanilla"]);
    g.state.players[2]!.hand.push(inst(80, "qc-tonic"), inst(81, "qc-tonic"));
    g._push(new DamageFrame("p1", "p2", 5, inst(71, "qc-bolt")));
    g._pump();
    expect(g.pending!.context?.needed).toBe(2); // deficit 5-4+1
    // p2 (dying, no tonic) passes; p3 plays one tonic; the re-ask needs 1
    expect(g.submit({ player: "p2", questionId: g.pending!.id, optionId: "pass" }).ok).toBe(true);
    expect(g.submit({ player: "p3", questionId: g.pending!.id, optionId: "respond:80" }).ok).toBe(true);
    expect(g.pending!.to).toBe("p3");
    expect(g.pending!.context?.needed).toBe(1);
  });
});

describe("discard-to-limit context", () => {
  it("reports the remaining overage", () => {
    const g = bareGame(["a", "b"]);
    g.state.players[0]!.hand.push(inst(1, "fx-blank"), inst(2, "fx-blank"), inst(3, "fx-blank"));
    g._push(new DiscardToLimitFrame("a", 1));
    g._pump();
    expect(g.pending!.context).toEqual({ needed: 2 });
    expect(g.submit({ player: "a", questionId: g.pending!.id, optionId: "discard:1" }).ok).toBe(true);
    expect(g.pending!.context).toEqual({ needed: 1 });
  });
});

describe("skill-offer context", () => {
  it("derives from a playedCard payload", () => {
    const g = bareGame(["a", "b"], ["fx-owl", "fx-vanilla"]); // fx-owl: optional after-card-played
    const played = inst(9, "fx-zap");
    fireTriggers(g, "after-card-played", { playedCard: { player: "b", card: played, targets: ["a"] } });
    g._pump();
    const q = g.pending!;
    expect(q.kind).toBe("skill-offer");
    expect(q.context).toEqual({ card: played, source: "b", targets: ["a"] });
  });

  it("derives from a damage payload including amount and via", () => {
    const g = qcGame(["qc-vanilla", "qc-fencer"]);
    const weapon = inst(72, "qc-bolt");
    const frame = new DamageFrame("p1", "p2", 2, weapon);
    frame.damage.redirected = { by: "p1" };
    g._push(frame);
    g._pump();
    const q = g.pending!;
    expect(q.kind).toBe("skill-offer");
    expect(q.to).toBe("p2");
    expect(q.context).toEqual({
      card: weapon,
      source: "p1",
      targets: ["p2"],
      amount: 2,
      via: "p1",
    });
  });

  // Rider (T4 review entry criterion): both replace-judgment and
  // claim-judgment are optional, so their skill-offer must name which card
  // is under judgment and whose judgment it is, exactly like the
  // damage/playedCard cases above.
  it("derives from a judgment payload", () => {
    const g = bareGame(["a", "b"], ["fx-swapper", "fx-vanilla"]); // fx-swapper: optional on-judgment-revealed skill
    g.state.players[0]!.hand.push(inst(1, "fx-blank")); // fx-judge-swap's `when` needs a hand card
    const revealed = inst(90, "fx-blank");
    g.state.resolution.push(revealed);
    fireTriggers(g, "on-judgment-revealed", { judgment: { player: "a", card: 90 } });
    g._pump();
    const q = g.pending!;
    expect(q.kind).toBe("skill-offer");
    expect(q.context).toEqual({ card: revealed, source: "a" });
  });
});
