import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerView, Question } from "@opencards/engine";
import { SocketAgent } from "../src/socket-agent.js";
import { PassPreferringAgent } from "../src/fallback-agent.js";

const question = (id: string, opts: [string, string][]): Question => ({
  id,
  to: "seat-0",
  kind: "play-phase-action",
  prompt: "q.test",
  options: opts.map(([oid, type]) => ({
    id: oid,
    label: `opt.${oid}`,
    action: type === "pass" ? { type: "pass" } : { type: "choose", value: oid },
  })),
});

const view = {} as PlayerView; // agents under test never read the view

describe("PassPreferringAgent", () => {
  it("takes the pass action when present", async () => {
    const a = new PassPreferringAgent(1);
    const q = question("q1", [["atk", "choose"], ["skip", "pass"]]);
    expect((await a.decide(view, q)).optionId).toBe("skip");
  });

  it("takes the no option on offers", async () => {
    const a = new PassPreferringAgent(1);
    const q = question("q1", [["yes", "choose"], ["no", "choose"]]);
    expect((await a.decide(view, q)).optionId).toBe("no");
  });

  it("falls back to a legal random pick otherwise", async () => {
    const a = new PassPreferringAgent(1);
    const q = question("q1", [["a", "choose"], ["b", "choose"]]);
    expect(["a", "b"]).toContain((await a.decide(view, q)).optionId);
  });
});

describe("SocketAgent", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("resolves decide() when an answer is delivered", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    const p = a.decide(view, question("q1", [["x", "choose"]]));
    expect(a.deliver("q1", "x")).toBe(true);
    expect(await p).toEqual({ questionId: "q1", optionId: "x" });
  });

  it("deliver() without a pending question reports false", () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    expect(a.deliver("q1", "x")).toBe(false);
  });

  it("grace expiry hands the pending question to the fallback", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    const p = a.decide(view, question("q1", [["atk", "choose"], ["skip", "pass"]]));
    a.onDisconnect();
    vi.advanceTimersByTime(60_000);
    expect(await p).toEqual({ questionId: "q1", optionId: "skip" });
  });

  it("past grace, later questions go straight to the fallback", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    a.onDisconnect();
    vi.advanceTimersByTime(60_000);
    const r = await a.decide(view, question("q2", [["skip", "pass"]]));
    expect(r.optionId).toBe("skip");
  });

  it("resume before grace keeps the question with the human", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    const p = a.decide(view, question("q1", [["x", "choose"]]));
    a.onDisconnect();
    vi.advanceTimersByTime(59_999);
    a.onResume();
    vi.advanceTimersByTime(10_000); // old timer must be dead
    expect(a.deliver("q1", "x")).toBe(true);
    expect(await p).toEqual({ questionId: "q1", optionId: "x" });
  });

  it("resume after grace restores control from the next question on", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    a.onDisconnect();
    vi.advanceTimersByTime(60_000);
    a.onResume();
    const p = a.decide(view, question("q3", [["x", "choose"]]));
    expect(a.deliver("q3", "x")).toBe(true);
    expect(await p).toEqual({ questionId: "q3", optionId: "x" });
  });

  it("deliver() ignores a stale questionId, leaving the current question pending", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    const p = a.decide(view, question("q2", [["x", "choose"]]));
    expect(a.deliver("q1", "stale")).toBe(false);
    expect(a.deliver("q2", "x")).toBe(true);
    expect(await p).toEqual({ questionId: "q2", optionId: "x" });
  });

  it("dispose() kills the grace timer before it fires: the fallback is never invoked", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    const p = a.decide(view, question("q1", [["atk", "choose"], ["skip", "pass"]]));
    let resolved = false;
    void p.then(() => {
      resolved = true;
    });
    a.onDisconnect();
    a.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(resolved).toBe(false);
  });

  it("re-arms the grace window on a second disconnect after resume", async () => {
    const a = new SocketAgent(new PassPreferringAgent(1), 60_000);
    a.onDisconnect();
    vi.advanceTimersByTime(60_000);
    a.onResume(); // lapse, then reconnect
    a.onDisconnect(); // second disconnect
    // asked while disconnected but inside the fresh grace window: must park
    // for the human, not fall through on a stale graceExpired flag
    const p = a.decide(view, question("q4", [["x", "choose"]]));
    vi.advanceTimersByTime(59_999); // still inside a fresh grace window
    expect(a.deliver("q4", "x")).toBe(true); // NOT already handed to fallback
    expect(await p).toEqual({ questionId: "q4", optionId: "x" });
  });
});
