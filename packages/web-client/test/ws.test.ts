import { describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION, type ServerMessage } from "@opencards/server";
import { connect } from "../src/ws.js";

class FakeSocket {
  static instances: FakeSocket[] = [];
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  send(s: string): void {
    this.sent.push(s);
  }
  close(): void {
    this.onclose?.();
  }
  // test drivers
  open(): void {
    this.onopen?.();
  }
  receive(m: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

const mkConn = (over: Partial<Parameters<typeof connect>[0]> = {}) => {
  FakeSocket.instances = [];
  const messages: ServerMessage[] = [];
  const dropped = vi.fn();
  const conn = connect({
    url: "ws://test",
    resume: false,
    onMessage: (m) => messages.push(m),
    onDrop: dropped,
    makeSocket: (u) => new FakeSocket(u) as unknown as WebSocket,
    retryMs: 1,
    ...over,
  });
  return { conn, messages, dropped, sock: () => FakeSocket.instances.at(-1)! };
};

describe("connect", () => {
  it("sends hello with the protocol version on open", () => {
    const { sock } = mkConn();
    sock().open();
    expect(JSON.parse(sock().sent[0]!)).toEqual({ t: "hello", protocolVersion: PROTOCOL_VERSION });
  });

  it("forwards known messages and drops unknown ones with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { messages, sock } = mkConn();
    sock().open();
    sock().receive({ t: "superseded" });
    sock().onmessage?.({ data: JSON.stringify({ t: "mystery" }) });
    expect(messages).toEqual([{ t: "superseded" }]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("reconnects with resume after a welcome, then gives up to onDrop", async () => {
    const { dropped, sock } = mkConn();
    sock().open();
    sock().receive({ t: "welcome", sessionToken: "tok", code: "AB12", seat: 1 });
    const first = sock();
    first.onclose?.(); // dropped by the network
    await vi.waitFor(() => expect(FakeSocket.instances.length).toBe(2));
    const second = sock();
    second.open();
    expect(JSON.parse(second.sent[0]!).t).toBe("hello");
    expect(JSON.parse(second.sent[1]!)).toEqual({ t: "resume", code: "AB12", sessionToken: "tok" });
    // exhaust the retry budget (5 attempts)
    for (let i = 0; i < 5; i++) {
      sock().onclose?.();
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(dropped).toHaveBeenCalled();
  });

  it("does not reconnect after close() and never resumes without a session", () => {
    const { conn, dropped, sock } = mkConn();
    sock().open();
    conn.close();
    expect(FakeSocket.instances.length).toBe(1);
    expect(dropped).not.toHaveBeenCalled();
  });
});
