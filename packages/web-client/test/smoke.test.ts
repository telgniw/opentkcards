import { afterEach, beforeEach, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGameServer, type RunningServer, type ServerMessage } from "@opencards/server";
import { connect, type GameConnection } from "../src/ws.js";

let server: RunningServer;
let conn: GameConnection | null = null;

beforeEach(async () => {
  server = await createGameServer({ port: 0, replaysDir: mkdtempSync(join(tmpdir(), "webc-")), graceMs: 60_000 });
});
afterEach(async () => {
  conn?.close();
  conn = null;
  await server.close();
});

const until = async (pred: () => boolean): Promise<void> => {
  const deadline = Date.now() + 15_000;
  while (!pred()) {
    if (Date.now() > deadline) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
};

it("creates a room, starts a game, receives views, and answers", async () => {
  const messages: ServerMessage[] = [];
  conn = connect({
    url: `ws://127.0.0.1:${server.port}`,
    resume: false,
    onMessage: (m) => messages.push(m),
    onDrop: () => {},
  });
  conn.send({ t: "create-room", name: "web", seatCount: 4 });
  await until(() => messages.some((m) => m.t === "welcome"));
  conn.send({ t: "start-game" });
  await until(() => messages.some((m) => m.t === "view" && m.view.pending?.question != null));
  const last = [...messages].reverse().find((m) => m.t === "view")!;
  const q = last.view.pending!.question!;
  expect(q.options.length).toBeGreaterThan(0);
  const before = messages.length;
  conn.send({ t: "answer", questionId: q.id, optionId: q.options[0]!.id });
  await until(() => messages.length > before);
  expect(messages.some((m) => m.t === "error")).toBe(false);
});
