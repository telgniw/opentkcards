import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_ALPHABET, newRoomCode, newToken } from "../src/session.js";
import { RoomRegistry } from "../src/registry.js";

describe("codes and tokens", () => {
  it("codes are 5 chars from the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const c = newRoomCode();
      expect(c).toHaveLength(5);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("tokens are long and unique", () => {
    const a = newToken();
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).not.toBe(newToken());
  });
});

describe("RoomRegistry", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const opts = () => ({ maxRooms: 2, lobbyIdleMs: 600_000 });

  it("creates rooms with unique codes and looks them up", () => {
    const reg = new RoomRegistry(opts());
    const a = reg.create((code) => makeStub(code));
    const b = reg.create((code) => makeStub(code));
    expect(a.code).not.toBe(b.code);
    expect(reg.get(a.code)).toBe(a);
    expect(reg.get("ZZZZZ")).toBeUndefined();
  });

  it("enforces the room cap", () => {
    const reg = new RoomRegistry(opts());
    reg.create((code) => makeStub(code));
    reg.create((code) => makeStub(code));
    expect(() => reg.create((code) => makeStub(code))).toThrow(/server-full/);
  });

  it("expires idle lobbies and frees their codes", () => {
    const reg = new RoomRegistry(opts());
    const a = reg.create((code) => makeStub(code));
    vi.advanceTimersByTime(600_001);
    expect(reg.get(a.code)).toBeUndefined();
    expect(a.closed).toBe(true);
  });

  it("remove() clears the expiry timer", () => {
    const reg = new RoomRegistry(opts());
    const a = reg.create((code) => makeStub(code));
    reg.remove(a.code);
    vi.advanceTimersByTime(600_001);
    expect(a.closed).toBe(false); // close was never called by the registry
  });

  it("closeAll() closes every room and cancels every timer", () => {
    const reg = new RoomRegistry(opts());
    const a = reg.create((code) => makeStub(code));
    const b = reg.create((code) => makeStub(code));
    reg.closeAll();
    expect(a.closed).toBe(true);
    expect(b.closed).toBe(true);
    expect(reg.get(a.code)).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closeAll() survives rooms that re-enter remove() from close()", () => {
    const reg = new RoomRegistry(opts());
    const makeReentrant = (code: string) => ({
      code,
      closed: false,
      close() {
        this.closed = true;
        reg.remove(code); // the real Room does this via onClose
      },
    });
    const a = reg.create(makeReentrant);
    const b = reg.create(makeReentrant);
    expect(() => reg.closeAll()).not.toThrow();
    expect(a.closed).toBe(true);
    expect(b.closed).toBe(true);
    expect(reg.get(a.code)).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});

// minimal shape the registry needs: code + close(); the real Room satisfies it
function makeStub(code: string) {
  return { code, closed: false, close() { this.closed = true; } };
}
