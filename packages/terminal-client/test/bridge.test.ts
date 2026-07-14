import { afterEach, beforeEach, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGameServer, PROTOCOL_VERSION, type PlayerView, type RunningServer, type ServerMessage } from "@opencards/server";
import { startBridge, type BridgeHandle } from "../src/bridge.js";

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

it("joins a room, mirrors a question to files, and forwards a written answer", async () => {
  const url = `ws://127.0.0.1:${server.port}`;
  const host = new HostClient();
  await host.connect(url);
  host.send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
  host.send({ t: "create-room", name: "host", seatCount: 4 });
  while (!host.welcome) await sleep(20);

  handle = startBridge({ url, dir, name: "bridge", join: host.welcome.code, pollMs: 50, onExit: () => {} });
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
