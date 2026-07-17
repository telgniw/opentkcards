import { afterEach, beforeEach, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGameServer, PROTOCOL_VERSION, type PlayerView, type RunningServer, type ServerMessage } from "@opencards/server";
import { startBridge, type BridgeHandle } from "../src/bridge.js";
import { mkView } from "./helpers.js";

// a stand-in for the global WebSocket that lets a test drive startBridge's
// onmessage handler directly with hand-built frames -- no real server, no
// timing races, byte-identical views on demand.
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: unknown[] = [];
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    /* no-op: nothing in these tests reads the close event */
  }
}

function withFakeSocket(run: () => void): void {
  const real = globalThis.WebSocket;
  FakeSocket.instances.length = 0;
  (globalThis as unknown as { WebSocket: unknown }).WebSocket = FakeSocket;
  try {
    run();
  } finally {
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = real;
  }
}

// minimal host harness over the built-in WebSocket (node >= 22)
class HostClient {
  ws!: WebSocket;
  views: PlayerView[] = [];
  roomStates = 0;
  welcome: { code: string } | null = null;

  async connect(url: string): Promise<void> {
    this.ws = new WebSocket(url);
    await new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = rej;
    });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data)) as ServerMessage;
      if (m.t === "view") this.views.push(m.view);
      if (m.t === "room-state") this.roomStates = m.players.length;
      if (m.t === "welcome") this.welcome = { code: m.code };
    };
  }
  send(m: unknown): void {
    this.ws.send(JSON.stringify(m));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let server: RunningServer;
let dir: string;
let handle: BridgeHandle | null = null;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "bridge-"));
  server = await createGameServer({ port: 0, replaysDir: dir, graceMs: 60_000 });
});
afterEach(async () => {
  handle?.close();
  handle = null;
  await server.close();
});

it("creates its --dir when it does not exist", () => {
  const nested = join(dir, "nested", "seat");
  handle = startBridge({ url: `ws://127.0.0.1:${server.port}`, dir: nested, name: "bridge", join: "XXXX", onExit: () => {} });
  // startBridge truncates game.log synchronously, so the dir must exist now
  expect(existsSync(join(nested, "game.log"))).toBe(true);
});

it("suppresses a repeated byte-identical view (renders the board once)", () => {
  withFakeSocket(() => {
    handle = startBridge({ url: "ws://fake", dir, name: "bridge", join: "XXXX", onExit: () => {} });
    const sock = FakeSocket.instances[0]!;
    const view = mkView();
    const frame = JSON.stringify({ t: "view", view } satisfies Extract<ServerMessage, { t: "view" }>);
    sock.onmessage!({ data: frame });
    sock.onmessage!({ data: frame });
    const log = readFileSync(join(dir, "game.log"), "utf8");
    const boardHeader = `--- turn: ${view.turn!.active} / ${view.turn!.phase} | draw pile ${view.drawPileCount} ---`;
    expect(log.split("\n").filter((l) => l === boardHeader)).toHaveLength(1);
  });
});

it("names the question's addressee and folds the kind into auto-answer notes", () => {
  withFakeSocket(() => {
    handle = startBridge({ url: "ws://fake", dir, name: "bridge", join: "XXXX", onExit: () => {} });
    const sock = FakeSocket.instances[0]!;
    const question = {
      id: "q7",
      to: "seat-0",
      kind: "play-phase-action",
      prompt: "p",
      options: [{ id: "o1", label: "pass", action: { type: "pass" as const } }],
    };
    const view: PlayerView = { ...mkView(), pending: { to: "seat-0", question } };
    sock.onmessage!({ data: JSON.stringify({ t: "view", view } satisfies Extract<ServerMessage, { t: "view" }>) });
    const log = readFileSync(join(dir, "game.log"), "utf8");
    expect(log).toContain("QUESTION q7 play-phase-action to seat-0");
    expect(log).toContain("(auto: only option for play-phase-action, submitted pass)");
    // the auto-answer isn't just logged -- it must actually go out over the wire
    expect(sock.sent).toContainEqual({ t: "answer", questionId: "q7", optionId: "o1" });
  });
});

it("joins a room, mirrors a question to files, and forwards a written answer", async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const host = new HostClient();
  await host.connect(url);
  host.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
  host.send({ t: "create-room", name: "host", seatCount: 4 });
  while (!host.welcome) await sleep(20);

  // leftovers from a "previous run" in the same dir: startBridge must treat
  // the stale answer as consumed (question ids restart at q1 per game, so it
  // could name a fresh question) and truncate the old narration
  writeFileSync(join(dir, "answer.txt"), "q1 2\n");
  writeFileSync(join(dir, "game.log"), "old game narration\n");
  handle = startBridge({ url, dir, name: "bridge", join: host.welcome.code, pollMs: 50, onExit: () => {} });
  expect(readFileSync(join(dir, "game.log"), "utf8")).not.toContain("old game narration");
  while (host.roomStates < 2) await sleep(20);
  host.send({ t: "start-game" });

  // pump both seats: the host answers its own questions with option 1;
  // when pending.json shows a bridge question, answer it through answer.txt
  let hostAnswered = "";
  let bridgeAnswered: string | null = null;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const v = host.views[host.views.length - 1];
    const q = v?.pending?.question;
    if (q && q.id !== hostAnswered) {
      hostAnswered = q.id;
      host.send({ t: "answer", questionId: q.id, optionId: q.options[0]!.id });
    }
    const p = join(dir, "pending.json");
    if (existsSync(p)) {
      const pending = JSON.parse(readFileSync(p, "utf8"));
      if (pending && pending.questionId && bridgeAnswered === null) {
        expect(pending.options.length).toBeGreaterThan(0);
        expect(Array.isArray(pending.board)).toBe(true);
        // the stale pre-run answer must never have been forwarded
        const logSoFar = readFileSync(join(dir, "game.log"), "utf8");
        expect(logSoFar).not.toContain("ANSWERING q1 option 2");
        expect(logSoFar).not.toContain("BAD ANSWER");
        // the QUESTION line names who it is addressed to (this bridge's seat)
        expect(logSoFar).toMatch(
          new RegExp(`QUESTION ${pending.questionId} ${pending.kind} to seat-\\d+`),
        );
        bridgeAnswered = pending.questionId;
        writeFileSync(join(dir, "answer.txt"), `${pending.questionId} 1\n`);
      }
      if (bridgeAnswered !== null && (pending === null || pending.questionId !== bridgeAnswered)) {
        // the bridge consumed our answer and moved on
        expect(readFileSync(join(dir, "game.log"), "utf8")).toContain(`ANSWERING ${bridgeAnswered}`);
        return;
      }
    }
    await sleep(50);
  }
  throw new Error("bridge never mirrored and answered a question");
}, 30_000);
