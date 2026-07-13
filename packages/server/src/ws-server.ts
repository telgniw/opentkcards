import { WebSocketServer, type WebSocket } from "ws";
import type { RoomRegistry } from "./registry.js";
import { Room, type RoomOptions } from "./room.js";
import type { Connection } from "./connection.js";
import { parseClientMessage, PROTOCOL_VERSION, type ServerMessage } from "./protocol.js";

const MAX_MESSAGE_BYTES = 4096;

export interface WsServerOptions {
  port: number;
  host: string;
  heartbeatMs: number;
  registry: RoomRegistry;
  roomOptions: Omit<RoomOptions, "onClose">;
}

export interface WsHandle {
  port: number;
  close(): Promise<void>;
}

interface SocketState {
  helloDone: boolean;
  room: Room | null;
  isAlive: boolean;
}

interface PingableSocket {
  ping(): void;
  terminate(): void;
}

// Exported for the unit test: a socket that missed a pong since the last
// sweep is silently dead — terminate it, which fires "close" and starts the
// seat's grace timer. Everyone else gets pinged and must pong before the
// next sweep.
export function heartbeatSweep<S extends PingableSocket, T extends { isAlive: boolean }>(
  states: Map<S, T>,
): void {
  for (const [ws, st] of states) {
    if (!st.isAlive) {
      ws.terminate();
      continue;
    }
    st.isAlive = false;
    ws.ping();
  }
}

export function startWsServer(o: WsServerOptions): Promise<WsHandle> {
  const wss = new WebSocketServer({ port: o.port, host: o.host });
  const states = new Map<WebSocket, SocketState>();

  wss.on("connection", (ws) => {
    const st: SocketState = { helloDone: false, room: null, isAlive: true };
    states.set(ws, st);
    const conn: Connection = {
      send: (m: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
      },
      close: () => ws.close(),
    };
    const fail = (
      code: Extract<ServerMessage, { t: "error" }>["code"],
      message: string,
      close = false,
    ) => {
      conn.send({ t: "error", code, message });
      if (close) ws.close();
    };

    ws.on("pong", () => (st.isAlive = true));
    ws.on("close", () => {
      st.room?.disconnect(conn);
      states.delete(ws);
    });
    ws.on("message", (data) => {
      const raw = String(data);
      if (Buffer.byteLength(raw) > MAX_MESSAGE_BYTES)
        return fail("oversized-message", "message too large", true);
      const p = parseClientMessage(raw);
      if (!p.ok) return fail(p.code, "could not parse message");
      const msg = p.msg;
      if (!st.helloDone) {
        if (msg.t !== "hello") return fail("hello-required", "say hello first");
        if (msg.protocolVersion !== PROTOCOL_VERSION)
          return fail("protocol-mismatch", `server speaks protocol ${PROTOCOL_VERSION}`, true);
        st.helloDone = true;
        return;
      }
      switch (msg.t) {
        case "hello":
          return; // repeated hello is harmless
        case "create-room": {
          if (msg.seatCount < 4 || msg.seatCount > 8)
            return fail("bad-seat-count", "seatCount must be 4-8");
          let room: Room;
          try {
            room = o.registry.create(
              (code) =>
                new Room(code, msg.seatCount, {
                  ...o.roomOptions,
                  onClose: (r) => o.registry.remove(r.code),
                }),
            );
          } catch {
            return fail("server-full", "room cap reached");
          }
          const j = room.join(msg.name, conn);
          if ("error" in j) return fail(j.error, "could not join own room");
          st.room = room;
          // note: the lobby-expiry timer keeps running until start-game
          conn.send({ t: "welcome", sessionToken: j.token, code: room.code, seat: j.seat });
          return;
        }
        case "join-room": {
          const room = o.registry.get(msg.code) as Room | undefined;
          if (!room) return fail("unknown-room", "no such room");
          const j = room.join(msg.name, conn);
          if ("error" in j) return fail(j.error, "could not join");
          st.room = room;
          conn.send({ t: "welcome", sessionToken: j.token, code: room.code, seat: j.seat });
          return;
        }
        case "resume": {
          const room = o.registry.get(msg.code) as Room | undefined;
          if (!room) return fail("unknown-room", "no such room");
          const r = room.resume(msg.sessionToken, conn);
          if ("error" in r) return fail(r.error, "could not resume");
          st.room = room;
          conn.send({ t: "welcome", sessionToken: msg.sessionToken, code: room.code, seat: r.seat });
          return;
        }
        case "start-game": {
          if (!st.room) return fail("wrong-phase", "join a room first");
          const r = st.room.startGame(conn);
          if (r.error) return fail(r.error, "could not start");
          o.registry.markStarted(st.room.code);
          return;
        }
        case "answer": {
          if (!st.room) return fail("wrong-phase", "join a room first");
          st.room.handleAnswer(conn, msg.questionId, msg.optionId);
          return;
        }
      }
    });
  });

  const heartbeat = setInterval(() => heartbeatSweep(states), o.heartbeatMs);

  return new Promise((resolve, reject) => {
    wss.once("error", reject);
    wss.once("listening", () => {
      const addr = wss.address();
      const port = typeof addr === "object" && addr ? addr.port : o.port;
      resolve({
        port,
        close: () =>
          new Promise<void>((res) => {
            clearInterval(heartbeat);
            for (const ws of states.keys()) ws.terminate();
            wss.close(() => res());
          }),
      });
    });
  });
}
