import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { Frame } from "../src/frames.js";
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
        { id: "p1", character: { id: "fx-vanilla", maxHp: 4 } },
        { id: "p2", character: { id: "fx-vanilla", maxHp: 4 } },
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
    expect(f.answered).toEqual({ type: "choose", value: "b" });
    expect(g.pending).toBeNull();
    expect(g.eventLog.some((e) => e.t === "answered")).toBe(true);
  });
});
