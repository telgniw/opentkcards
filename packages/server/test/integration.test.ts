import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RandomAgent } from "@opencards/engine";
import { createGameServer, type RunningServer } from "../src/server.js";
import { PROTOCOL_VERSION, type ServerMessage } from "../src/protocol.js";

// tiny client harness over the built-in WebSocket
class TestClient {
  ws!: WebSocket;
  inbox: ServerMessage[] = [];
  private waiters: ((m: ServerMessage) => void)[] = [];

  async connect(url: string): Promise<void> {
    this.ws = new WebSocket(url);
    await new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = rej;
    });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data)) as ServerMessage;
      this.inbox.push(m);
      this.waiters.splice(0).forEach((w) => w(m));
    };
  }

  send(m: unknown): void {
    this.ws.send(JSON.stringify(m));
  }

  // resolve on the next message matching pred (checks backlog first);
  // callers narrow the returned union themselves
  async next(pred: (m: ServerMessage) => boolean, timeoutMs = 5000): Promise<ServerMessage> {
    const hit = this.inbox.find((m) => pred(m));
    if (hit) {
      this.inbox.splice(this.inbox.indexOf(hit), 1);
      return hit;
    }
    return new Promise<ServerMessage>((res, rej) => {
      const timer = setTimeout(() => rej(new Error("timeout waiting for message")), timeoutMs);
      const arm = (m: ServerMessage) => {
        if (pred(m)) {
          clearTimeout(timer);
          const idx = this.inbox.indexOf(m);
          if (idx >= 0) this.inbox.splice(idx, 1);
          res(m);
        } else this.waiters.push(arm);
      };
      this.waiters.push(arm);
    });
  }

  close(): void {
    this.ws.close();
  }
}

describe("server over real sockets", () => {
  let server: RunningServer;
  let dir: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "srv-"));
    server = await createGameServer({ port: 0, replaysDir: dir, graceMs: 200 });
  });
  afterEach(async () => {
    await server.close();
  });

  const url = () => `ws://127.0.0.1:${server.port}`;

  it("rejects a protocol version mismatch and closes", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "hello", protocolVersion: 999 });
    const err = await c.next((m) => m.t === "error");
    expect(err.t === "error" && err.code).toBe("protocol-mismatch");
  });

  it("requires hello before anything else", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "start-game" });
    const err = await c.next((m) => m.t === "error");
    expect(err.t === "error" && err.code).toBe("hello-required");
  });

  it("heartbeat sweep pings live sockets and terminates silent ones", async () => {
    const { heartbeatSweep } = await import("../src/ws-server.js");
    const mkSock = () => {
      const s = { pinged: false, terminated: false, ping: () => void (s.pinged = true), terminate: () => void (s.terminated = true) };
      return s;
    };
    const live = mkSock();
    const dead = mkSock();
    const states = new Map([
      [live, { isAlive: true }],
      [dead, { isAlive: false }],
    ]);
    heartbeatSweep(states);
    expect(live.pinged).toBe(true);
    expect(states.get(live)!.isAlive).toBe(false); // must pong before next sweep
    expect(live.terminated).toBe(false);
    expect(dead.terminated).toBe(true);
  });

  it("plays a full 4-seat game: one human socket vs bots, replay persisted", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    await c.next((m) => m.t === "welcome");
    c.send({ t: "start-game" });
    const rng = new RandomAgent(99);
    let answered = "";
    let sawWindowContext = false;
    for (let i = 0; i < 3000; i++) {
      const v = await c.next((m) => m.t === "view");
      if (v.t !== "view") throw new Error("unreachable");
      expect(Array.isArray(v.view.resolution)).toBe(true);
      if (v.view.finished) {
        expect(v.view.winners.length).toBeGreaterThan(0);
        expect(readdirSync(dir)).toHaveLength(1);
        expect(sawWindowContext).toBe(true);
        expect(v.view.seats.every((s) => s.role !== null)).toBe(true);
        return;
      }
      const q = v.view.pending?.question;
      if (q?.kind === "response-window" && q.context?.card !== undefined) sawWindowContext = true;
      if (q && q.id !== answered) {
        answered = q.id;
        const a = await rng.decide(v.view, q);
        c.send({ t: "answer", questionId: a.questionId, optionId: a.optionId });
      }
    }
    throw new Error("game did not finish within 3000 views");
  }, 30_000);

  it("a dropped socket resumes with its token and finishes the game", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    const w = await c.next((m) => m.t === "welcome");
    if (w.t !== "welcome") throw new Error("unreachable");
    c.send({ t: "start-game" });
    await c.next((m) => m.t === "view");
    c.close(); // drop mid-game; grace is 200ms, fallback takes over

    await new Promise((r) => setTimeout(r, 400));
    const c2 = new TestClient();
    await c2.connect(url());
    c2.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c2.send({ t: "resume", code: w.code, sessionToken: w.sessionToken });
    const w2 = await c2.next((m) => m.t === "welcome");
    expect(w2.t).toBe("welcome");
    // the resumed socket immediately holds a current view (or the game
    // already finished under the fallback — both prove the resume path)
    const v = await c2.next((m) => m.t === "view");
    expect(v.t).toBe("view");
  }, 30_000);

  it("a second create-room abandons the first lobby", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    const wa = await c.next((m) => m.t === "welcome");
    if (wa.t !== "welcome") throw new Error("unreachable");
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    const wb = await c.next((m) => m.t === "welcome"); // still functional in room B
    expect(wb.t === "welcome" && wb.code).not.toBe(wa.code);

    // the abandoned single-member lobby closed via host-leave
    const c2 = new TestClient();
    await c2.connect(url());
    c2.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c2.send({ t: "join-room", code: wa.code, name: "guest" });
    const err = await c2.next((m) => m.t === "error");
    expect(err.t === "error" && err.code).toBe("unknown-room");
  });

  it("create -> start -> create leaves no zombie: the first seat resumes", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    const wa = await c.next((m) => m.t === "welcome");
    if (wa.t !== "welcome") throw new Error("unreachable");
    c.send({ t: "start-game" });
    await c.next((m) => m.t === "view");
    // switching rooms must disconnect the playing seat into grace/fallback
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    await c.next((m) => m.t === "welcome");

    const c2 = new TestClient();
    await c2.connect(url());
    c2.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c2.send({ t: "resume", code: wa.code, sessionToken: wa.sessionToken });
    const w2 = await c2.next((m) => m.t === "welcome");
    expect(w2.t).toBe("welcome");
    const v = await c2.next((m) => m.t === "view");
    expect(v.t).toBe("view");

    // discriminates against the old overwrite behavior: without the detach,
    // the seat's conn would still be client 1's socket and this resume would
    // supersede and close it, killing its live seat in room B
    await new Promise((r) => setTimeout(r, 50));
    expect(c.inbox.find((m) => m.t === "superseded")).toBeUndefined();
    expect(c.ws.readyState).toBe(WebSocket.OPEN);
  }, 30_000);

  it("a transport-fault frame kills only that socket, not the process", async () => {
    // > 16 KiB maxPayload: ws's Receiver emits 'error' on the server socket;
    // the server must terminate that socket only, never the process
    const a = new TestClient();
    await a.connect(url());
    a.ws.onerror = () => {}; // the terminated socket errors client-side too
    a.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    a.ws.send("x".repeat(20_000));

    // 4096 < frame < 16384: the app-level cap answers gracefully and closes
    const mid = new TestClient();
    await mid.connect(url());
    mid.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    mid.ws.send("y".repeat(5_000));
    const err = await mid.next((m) => m.t === "error");
    expect(err.t === "error" && err.code).toBe("oversized-message");

    // a fresh client proves the process survived and still serves
    const b = new TestClient();
    await b.connect(url());
    b.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    b.send({ t: "create-room", name: "human", seatCount: 4 });
    const w = await b.next((m) => m.t === "welcome");
    expect(w.t).toBe("welcome");
  });

  it("rejects joining your own room; the room stays intact", async () => {
    const c = new TestClient();
    await c.connect(url());
    c.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    c.send({ t: "create-room", name: "human", seatCount: 4 });
    const w = await c.next((m) => m.t === "welcome");
    if (w.t !== "welcome") throw new Error("unreachable");
    c.send({ t: "join-room", code: w.code, name: "human-again" });
    const err = await c.next((m) => m.t === "error");
    expect(err.t === "error" && err.code).toBe("wrong-phase");

    // single-membered lobby: the create-join broadcast lists exactly one
    // player, and the rejected join never broadcast another room-state
    const rs = await c.next((m) => m.t === "room-state");
    expect(rs.t === "room-state" && rs.players).toHaveLength(1);

    c.send({ t: "start-game" });
    const v = await c.next((m) => m.t === "view");
    expect(v.t).toBe("view");
  });

  it("a throwing room method fails only that socket with internal-error", async () => {
    const { handleMessage } = await import("../src/ws-server.js");
    const sent: ServerMessage[] = [];
    let closed = false;
    const conn = { send: (m: ServerMessage) => void sent.push(m), close: () => void (closed = true) };
    const st = {
      helloDone: true,
      isAlive: true,
      room: { startGame: () => { throw new Error("boom"); } } as never,
    };
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() =>
        // registry/roomOptions are never reached: startGame throws first
        handleMessage(st, conn, { t: "start-game" }, { registry: undefined, roomOptions: undefined } as never),
      ).not.toThrow();
    } finally {
      errSpy.mockRestore();
    }
    expect(sent).toEqual([{ t: "error", code: "internal-error", message: "unexpected server error" }]);
    expect(closed).toBe(true);
  });
});
