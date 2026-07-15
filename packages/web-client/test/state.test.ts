import { describe, expect, it } from "vitest";
import type { PlayerView } from "@opencards/server";
import { initialState, reduce, seatNames } from "../src/state.js";
import { mkView } from "./helpers.js";

const welcome = { t: "welcome" as const, sessionToken: "tok", code: "AB12", seat: 1 };
const room = {
  t: "room-state" as const,
  phase: "lobby" as const,
  seatCount: 4,
  host: 0,
  players: [{ seat: 0, name: "yi", connected: true, bot: false }],
};

describe("reduce", () => {
  it("welcome moves home to lobby and records code and seat", () => {
    const s = reduce(initialState, welcome);
    expect(s.screen).toBe("lobby");
    expect(s.code).toBe("AB12");
    expect(s.seat).toBe(1);
  });

  it("a view replaces the previous view wholesale and drives the screen", () => {
    let s = reduce(initialState, welcome);
    const v1 = mkView();
    s = reduce(s, { t: "view", view: v1 });
    expect(s.screen).toBe("game");
    expect(s.view).toBe(v1);
    const v2 = mkView({ finished: true, winners: ["seat-0"] });
    s = reduce(s, { t: "view", view: v2 });
    expect(s.screen).toBe("gameover");
    expect(s.view).toBe(v2); // no merging
  });

  it("local-submitted disables until a different question arrives", () => {
    let s = reduce(initialState, welcome);
    const q = { id: "q7", to: "seat-1", kind: "response-window", prompt: "q.respond-dodge", options: [] };
    const withQ = (id: string): PlayerView =>
      mkView({ pending: { to: "seat-1", question: { ...q, id } } });
    s = reduce(s, { t: "view", view: withQ("q7") });
    s = reduce(s, { t: "local-submitted", questionId: "q7" });
    expect(s.submittedQuestionId).toBe("q7");
    s = reduce(s, { t: "view", view: withQ("q7") }); // re-broadcast, same question
    expect(s.submittedQuestionId).toBe("q7");
    s = reduce(s, { t: "view", view: withQ("q8") }); // new question re-enables
    expect(s.submittedQuestionId).toBeNull();
  });

  it("an error surfaces inline and re-enables options", () => {
    let s = reduce(initialState, welcome);
    s = reduce(s, { t: "local-submitted", questionId: "q7" });
    s = reduce(s, { t: "error", code: "not-your-question", message: "not yours" });
    expect(s.error).toBe("not yours");
    expect(s.submittedQuestionId).toBeNull();
  });

  it("superseded and crashed park the client on terminal screens", () => {
    let s = reduce(initialState, welcome);
    expect(reduce(s, { t: "superseded" }).screen).toBe("superseded");
    s = reduce(s, { ...room, phase: "crashed" });
    expect(s.screen).toBe("crashed");
  });

  it("local-drop reports a lost connection; local-reset returns home", () => {
    let s = reduce(initialState, welcome);
    s = reduce(s, { t: "local-drop" });
    expect(s.error).not.toBeNull();
    expect(reduce(s, { t: "local-reset" })).toEqual(initialState);
  });

  it("seatNames maps lobby seats", () => {
    const s = reduce(initialState, room);
    expect(seatNames(s.room).get(0)).toBe("yi");
  });

  it("a room-crashed error parks the client on the crashed screen", () => {
    let s = reduce(initialState, welcome);
    s = reduce(s, { t: "view", view: mkView() });
    s = reduce(s, { t: "local-submitted", questionId: "q7" });
    s = reduce(s, { t: "error", code: "room-crashed", message: "room crashed" });
    expect(s.screen).toBe("crashed");
    expect(s.error).toBe("room crashed");
    expect(s.submittedQuestionId).toBeNull();
  });

  it("welcome after resume does not yank an in-game client back to lobby", () => {
    let s = reduce(initialState, welcome);
    s = reduce(s, { t: "view", view: mkView() });
    expect(s.screen).toBe("game");
    s = reduce(s, welcome); // resume re-sends welcome
    expect(s.screen).toBe("game");
    expect(s.code).toBe("AB12");
  });

  it("room-state phases playing and finished leave game screens alone", () => {
    let s = reduce(initialState, welcome);
    s = reduce(s, { t: "view", view: mkView() });
    s = reduce(s, { ...room, phase: "playing" });
    expect(s.screen).toBe("game");
    s = reduce(s, { t: "view", view: mkView({ finished: true, winners: ["seat-0"] }) });
    s = reduce(s, { ...room, phase: "finished" });
    expect(s.screen).toBe("gameover");
  });

  it("a view clears a prior error", () => {
    let s = reduce(initialState, welcome);
    s = reduce(s, { t: "error", code: "not-your-question", message: "not yours" });
    expect(s.error).toBe("not yours");
    s = reduce(s, { t: "view", view: mkView() });
    expect(s.error).toBeNull();
  });
});
