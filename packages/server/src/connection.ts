import type { ServerMessage } from "./protocol.js";

// The room core's entire knowledge of a transport: something that can
// receive server messages and be closed. ws binds this in ws-server.ts;
// tests bind an in-memory fake.
export interface Connection {
  send(msg: ServerMessage): void;
  close(): void;
}
