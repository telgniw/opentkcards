import { RandomAgent, type Agent, type ContentModule } from "@opencards/engine";
import { baseSet, CHARACTER } from "@opencards/base-set";
import { RoomRegistry } from "./registry.js";
import { PassPreferringAgent } from "./fallback-agent.js";
import { randomSeed } from "./session.js";
import type { RoomOptions } from "./room.js";
import { startWsServer, type WsHandle } from "./ws-server.js";

export interface ServerOptions {
  port?: number; // default 8080; 0 for ephemeral
  host?: string; // default 127.0.0.1 — exposing the server is an explicit choice
  replaysDir?: string; // default ./replays
  maxRooms?: number; // default 100
  lobbyIdleMs?: number; // default 600_000
  graceMs?: number; // default 60_000
  lingerMs?: number; // default 60_000
  heartbeatMs?: number; // default 15_000
  content?: ContentModule[]; // default [baseSet]
  mode?: string; // default hidden-roles
  characterPool?: string[]; // default all base-set characters
  botFactory?: (seat: number) => Agent;
  fallbackFactory?: (seat: number) => Agent;
}

export interface RunningServer {
  port: number;
  registry: RoomRegistry;
  close(): Promise<void>;
}

export async function createGameServer(o: ServerOptions = {}): Promise<RunningServer> {
  const registry = new RoomRegistry({
    maxRooms: o.maxRooms ?? 100,
    lobbyIdleMs: o.lobbyIdleMs ?? 600_000,
  });
  const roomOptions: Omit<RoomOptions, "onClose"> = {
    content: o.content ?? [baseSet],
    mode: o.mode ?? "hidden-roles",
    characterPool: o.characterPool ?? Object.values(CHARACTER),
    graceMs: o.graceMs ?? 60_000,
    lingerMs: o.lingerMs ?? 60_000,
    replaysDir: o.replaysDir ?? "./replays",
    botFactory: o.botFactory ?? (() => new RandomAgent(randomSeed())),
    fallbackFactory: o.fallbackFactory ?? (() => new PassPreferringAgent(randomSeed())),
    randomSeed,
  };
  const ws: WsHandle = await startWsServer({
    port: o.port ?? 8080,
    host: o.host ?? "127.0.0.1",
    heartbeatMs: o.heartbeatMs ?? 15_000,
    registry,
    roomOptions,
  });
  return {
    port: ws.port,
    registry,
    close: async () => {
      registry.closeAll(); // rooms clear linger/grace timers so the process can exit
      await ws.close();
    },
  };
}
