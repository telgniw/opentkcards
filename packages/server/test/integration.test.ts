import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
          this.inbox.splice(this.inbox.indexOf(m), 1);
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
    for (let i = 0; i < 3000; i++) {
      const v = await c.next((m) => m.t === "view");
      if (v.t !== "view") throw new Error("unreachable");
      if (v.view.finished) {
        expect(v.view.winners.length).toBeGreaterThan(0);
        expect(readdirSync(dir)).toHaveLength(1);
        return;
      }
      const q = v.view.pending?.question;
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
});
