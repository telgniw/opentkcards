import { describe, expect, it } from "vitest";
import { parseClientMessage, PROTOCOL_VERSION } from "../src/protocol.js";

describe("parseClientMessage", () => {
  it("accepts every well-formed client message", () => {
    const ok = [
      { t: "hello", protocolVersion: PROTOCOL_VERSION },
      { t: "create-room", name: "yi", seatCount: 4 },
      { t: "join-room", code: "ABCDE", name: "guest" },
      { t: "resume", code: "ABCDE", sessionToken: "tok" },
      { t: "start-game" },
      { t: "answer", questionId: "q1", optionId: "o1" },
    ];
    for (const m of ok) {
      const r = parseClientMessage(JSON.stringify(m));
      expect(r).toEqual({ ok: true, msg: m });
    }
  });

  it("strips unknown extra fields on reconstruction", () => {
    expect(parseClientMessage(JSON.stringify({ t: "start-game", evil: 1 }))).toEqual({
      ok: true,
      msg: { t: "start-game" },
    });
  });

  it("rejects malformed JSON", () => {
    expect(parseClientMessage("{nope")).toEqual({ ok: false, code: "malformed-message" });
  });

  it("rejects unknown message types", () => {
    expect(parseClientMessage(JSON.stringify({ t: "hack" }))).toEqual({
      ok: false,
      code: "unknown-message",
    });
  });

  it("rejects structurally wrong fields", () => {
    const bad = [
      { t: "hello" },
      { t: "create-room", name: 3, seatCount: 4 },
      { t: "create-room", name: "yi" },
      { t: "join-room", code: "ABCDE" },
      { t: "answer", questionId: "q1" },
      { t: "join-room", code: "ABCDE", name: "x".repeat(25) },
      { t: "create-room", name: "", seatCount: 4 },
      { t: "create-room", name: "yi", seatCount: 4.5 },
    ];
    for (const m of bad)
      expect(parseClientMessage(JSON.stringify(m))).toEqual({
        ok: false,
        code: "malformed-message",
      });
  });
});
