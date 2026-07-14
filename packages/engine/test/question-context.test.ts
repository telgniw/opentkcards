import { describe, expect, it } from "vitest";
import { bareGame } from "./helpers.js";
import { ResponseWindowFrame, ChooseFrame } from "../src/respond.js";
import type { CardInstance } from "../src/events.js";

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
