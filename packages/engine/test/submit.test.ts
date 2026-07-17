import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { Frame, STACK_DEPTH_CAP } from "../src/frames.js";
import type { ChosenAction } from "../src/questions.js";
import { buildRegistry } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";

class AskOnce extends Frame {
  answered: ChosenAction | null = null;
  proceed(g: Game, answer?: ChosenAction): void {
    if (answer) {
      this.answered = answer;
      g._pop(this);
      return;
    }
    g._ask(this, {
      id: g._nextQuestionId(),
      to: "p1",
      kind: "choose",
      prompt: "q.test",
      options: [
        { id: "a", label: "opt.a", action: { type: "choose", value: "a" } },
        { id: "b", label: "opt.b", action: { type: "choose", value: "b" } },
      ],
    });
  }
}

function gameWithQuestion() {
  const g = Game.forTest(
    initialState({
      players: [
        { id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
        { id: "p2", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } },
      ],
      draw: [],
      rng: seedRng(1),
    }),
    buildRegistry([]),
  );
  const f = new AskOnce();
  g._push(f);
  g._pump();
  return { g, f };
}

describe("submit validation", () => {
  it("exposes the pending question", () => {
    const { g } = gameWithQuestion();
    expect(g.pending?.to).toBe("p1");
    expect(g.pending?.options.map((o) => o.id)).toEqual(["a", "b"]);
  });

  it("rejects answers from the wrong player without state change", () => {
    const { g } = gameWithQuestion();
    const before = g.eventLog.length;
    const r = g.submit({ player: "p2", questionId: g.pending!.id, optionId: "a" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("not-awaiting-you");
    expect(g.eventLog.length).toBe(before);
  });

  it("rejects stale question ids and unknown options", () => {
    const { g } = gameWithQuestion();
    expect(
      g.submit({ player: "p1", questionId: "q-stale", optionId: "a" }),
    ).toMatchObject({ ok: false, error: { code: "unknown-question" } });
    expect(
      g.submit({ player: "p1", questionId: g.pending!.id, optionId: "zzz" }),
    ).toMatchObject({ ok: false, error: { code: "unknown-option" } });
  });

  it("routes a valid answer to the asking frame and emits answered", () => {
    const { g, f } = gameWithQuestion();
    const r = g.submit({ player: "p1", questionId: g.pending!.id, optionId: "b" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.events.some((e) => e.t === "answered")).toBe(true);
    }
    expect(f.answered).toEqual({ type: "choose", value: "b" });
    expect(g.pending).toBeNull();
    expect(g.eventLog.some((e) => e.t === "answered")).toBe(true);
  });

  it("a frame can ask a follow-up question within the same submit", () => {
    class AskTwice extends Frame {
      second = false;
      proceed(g: Game, answer?: ChosenAction): void {
        if (!answer) {
          g._ask(this, {
            id: g._nextQuestionId(),
            to: "p1",
            kind: "choose",
            prompt: "q.first",
            options: [
              { id: "a", label: "opt.a", action: { type: "choose", value: "a" } },
            ],
          });
          return;
        }
        if (!this.second) {
          this.second = true;
          g._ask(this, {
            id: g._nextQuestionId(),
            to: "p1",
            kind: "choose",
            prompt: "q.second",
            options: [
              { id: "x", label: "opt.x", action: { type: "choose", value: "x" } },
            ],
          });
          return;
        }
        g._pop(this);
      }
    }
    const g = Game.forTest(
      initialState({
        players: [{ id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } }],
        draw: [],
        rng: seedRng(1),
      }),
      buildRegistry([]),
    );
    g._push(new AskTwice());
    g._pump();
    const first = g.pending!;
    const r = g.submit({ player: "p1", questionId: first.id, optionId: "a" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.pending?.id).not.toBe(first.id);
      expect(r.pending?.prompt).toBe("q.second");
    }
  });

  it("rejects submissions after the game has finished", () => {
    const { g } = gameWithQuestion();
    g._emit({ t: "game-ended", winners: ["p1"], reason: "test" });
    expect(
      g.submit({ player: "p1", questionId: g.pending?.id ?? "q1", optionId: "a" }),
    ).toMatchObject({ ok: false, error: { code: "game-finished" } });
  });

  it("_ask enforces single pending question, options, and unique ids", () => {
    const { g, f } = gameWithQuestion();
    const q = (id: string, options: { id: string }[]) => ({
      id,
      to: "p1",
      kind: "choose",
      prompt: "q.t",
      options: options.map((o) => ({
        id: o.id,
        label: "opt",
        action: { type: "choose", value: o.id } as const,
      })),
    });
    expect(() => g._ask(f, q("q-dup", [{ id: "a" }]))).toThrow(/already pending/);
    g.submit({ player: "p1", questionId: g.pending!.id, optionId: "a" });
    expect(() => g._ask(f, q("q-empty", []))).toThrow(/no options/);
    expect(() => g._ask(f, q("q-dupopt", [{ id: "a" }, { id: "a" }]))).toThrow(
      /duplicate option/,
    );
  });

  it("stack depth cap throws loudly", () => {
    const g = Game.forTest(
      initialState({
        players: [{ id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } }],
        draw: [],
        rng: seedRng(1),
      }),
      buildRegistry([]),
    );
    class Noop extends Frame {
      proceed(): void {}
    }
    for (let i = 0; i < STACK_DEPTH_CAP; i++) g._push(new Noop());
    expect(() => g._push(new Noop())).toThrow(/depth cap/);
  });

  it("pump iteration cap catches non-progressing frames", () => {
    const g = Game.forTest(
      initialState({
        players: [{ id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } }],
        draw: [],
        rng: seedRng(1),
      }),
      buildRegistry([]),
    );
    class Spinner extends Frame {
      proceed(): void {}
    }
    g._push(new Spinner());
    expect(() => g._pump()).toThrow(/iteration cap/);
  });

  it("a throwing frame poisons the game: submit rethrows then reports game-crashed", () => {
    class Bomb extends Frame {
      proceed(g: Game, answer?: ChosenAction): void {
        if (answer) throw new Error("boom");
        g._ask(this, {
          id: g._nextQuestionId(),
          to: "p1",
          kind: "choose",
          prompt: "q.bomb",
          options: [
            { id: "a", label: "opt.a", action: { type: "choose", value: "a" } },
          ],
        });
      }
    }
    const g = Game.forTest(
      initialState({
        players: [{ id: "p1", character: { id: "fx-vanilla", maxHp: 4, faction: "fx-north" } }],
        draw: [],
        rng: seedRng(1),
      }),
      buildRegistry([]),
    );
    g._push(new Bomb());
    g._pump();
    const qid = g.pending!.id;
    expect(() =>
      g.submit({ player: "p1", questionId: qid, optionId: "a" }),
    ).toThrow(/boom/);
    expect(g.crashed).toBe(true);
    expect(
      g.submit({ player: "p1", questionId: qid, optionId: "a" }),
    ).toMatchObject({ ok: false, error: { code: "game-crashed" } });
  });
});
