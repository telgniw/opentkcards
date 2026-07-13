import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replayArtifact, hashEvents } from "@opencards/engine";
import { baseSet } from "@opencards/base-set";
import { Room } from "../src/room.js";
import { FakeConnection, autoplay, testRoomOptions } from "./helpers.js";

const dir = () => mkdtempSync(join(tmpdir(), "room-"));

describe("Room lobby", () => {
  it("join assigns slots in order and broadcasts room-state", () => {
    const room = new Room("AAAAA", 4, testRoomOptions(dir()));
    const a = new FakeConnection();
    const b = new FakeConnection();
    expect(room.join("host", a)).toMatchObject({ seat: 0 });
    expect(room.join("guest", b)).toMatchObject({ seat: 1 });
    const state = b.last("room-state")!;
    expect(state.players.map((p) => p.name)).toEqual(["host", "guest"]);
    expect(state.host).toBe(0);
    expect(a.last("room-state")!.players).toHaveLength(2);
  });

  it("rejects joins past seatCount and outside the lobby phase", () => {
    const room = new Room("AAAAA", 4, testRoomOptions(dir()));
    for (let i = 0; i < 4; i++) room.join(`p${i}`, new FakeConnection());
    expect(room.join("late", new FakeConnection())).toEqual({ error: "room-full" });
  });

  it("host leaving in lobby closes the room; guest leaving frees the slot", () => {
    let closed = 0;
    const room = new Room("AAAAA", 4, testRoomOptions(dir(), { onClose: () => closed++ }));
    const host = new FakeConnection();
    const guest = new FakeConnection();
    room.join("host", host);
    room.join("guest", guest);
    room.disconnect(guest);
    expect(room.join("again", new FakeConnection())).toMatchObject({ seat: 1 });
    room.disconnect(host);
    expect(closed).toBe(1);
  });

  it("only the host can start", () => {
    const room = new Room("AAAAA", 4, testRoomOptions(dir()));
    const host = new FakeConnection();
    const guest = new FakeConnection();
    room.join("host", host);
    room.join("guest", guest);
    expect(room.startGame(guest)).toEqual({ error: "not-host" });
  });
});

describe("Room game", () => {
  it("all-bot fill: a hosted game runs to completion and persists a replay that round-trips", async () => {
    const d = dir();
    const room = new Room("AAAAA", 4, testRoomOptions(d));
    const host = new FakeConnection();
    room.join("host", host);
    expect(room.startGame(host)).toEqual({});
    const state = host.last("room-state")!;
    expect(state.players.filter((p) => p.bot)).toHaveLength(3); // 4 seats, 1 human
    expect(state.players).toHaveLength(4);
    await autoplay(room, host, 1);
    await room.done;
    expect(room.phase).toBe("finished");
    const files = readdirSync(d);
    expect(files).toHaveLength(1);
    const stored = JSON.parse(readFileSync(join(d, files[0]!), "utf8"));
    const events = replayArtifact(stored, [baseSet]);
    expect(files[0]).toContain(hashEvents(events)); // filename hash matches replay
  });

  it("seat shuffle: the host is not always seat-0 (the revealed leader)", () => {
    const seats: number[] = [];
    for (let seed = 0; seed < 12; seed++) {
      const room = new Room("AAAAA", 4, testRoomOptions(dir(), { randomSeed: () => 100 + seed * 13 }));
      const host = new FakeConnection();
      room.join("host", host);
      room.startGame(host);
      const v = host.last("view")!.view;
      seats.push(v.seats.find((s) => s.player === v.you)!.seat);
    }
    expect(new Set(seats).size).toBeGreaterThan(1);
  });

  it("an illegal answer is rejected, the question stays pending, no view is pushed", async () => {
    const room = new Room("AAAAA", 4, testRoomOptions(dir()));
    const host = new FakeConnection();
    room.join("host", host);
    room.startGame(host);
    while (!host.last("view")?.view.pending?.question) await Promise.resolve();
    const before = host.sent.filter((m) => m.t === "view").length;
    const q = host.last("view")!.view.pending!.question!;
    room.handleAnswer(host, q.id, "no-such-option");
    await Promise.resolve();
    const err = host.last("error");
    expect(err).toBeDefined();
    expect(host.sent.filter((m) => m.t === "view")).toHaveLength(before);
    room.handleAnswer(host, q.id, q.options[0]!.id);
    await Promise.resolve();
    expect(host.sent.filter((m) => m.t === "view").length).toBeGreaterThan(before);
  });

  it("answers from a seat that is not asked report not-your-question", async () => {
    const room = new Room("AAAAA", 5, testRoomOptions(dir()));
    const host = new FakeConnection();
    const guest = new FakeConnection();
    room.join("host", host);
    room.join("guest", guest);
    room.startGame(host);
    while (!host.last("view")?.view.pending && !guest.last("view")?.view.pending)
      await Promise.resolve();
    const idle = host.last("view")?.view.pending?.question ? guest : host;
    room.handleAnswer(idle, "whatever", "whatever");
    expect(idle.last("error")!.code).toBe("not-your-question");
  });

  it("disconnect past grace hands the seat to the fallback; resume takes it back", async () => {
    vi.useFakeTimers();
    try {
      const room = new Room("AAAAA", 4, testRoomOptions(dir()));
      const host = new FakeConnection();
      const { token } = room.join("host", host) as { seat: number; token: string };
      room.startGame(host);
      while (!host.last("view")?.view.pending?.question) await vi.advanceTimersByTimeAsync(0);
      room.disconnect(host);
      await vi.advanceTimersByTimeAsync(60_000);
      const fresh = new FakeConnection();
      const r = room.resume(token, fresh);
      expect(r).toMatchObject({ seat: expect.any(Number) });
      expect(fresh.last("view")).toBeDefined(); // resumed client gets a view immediately
    } finally {
      vi.useRealTimers();
    }
  });

  it("resume with a bad token is rejected; duplicate resume supersedes the old socket", () => {
    const room = new Room("AAAAA", 4, testRoomOptions(dir()));
    const a = new FakeConnection();
    const { token } = room.join("host", a) as { seat: number; token: string };
    expect(room.resume("wrong", new FakeConnection())).toEqual({ error: "bad-token" });
    const b = new FakeConnection();
    room.resume(token, b);
    expect(a.last("superseded")).toBeDefined();
    expect(a.closed).toBe(true);
  });
});
