import { RandomAgent } from "@opencards/engine";
import { baseSet, CHARACTER } from "@opencards/base-set";
import type { Connection } from "../src/connection.js";
import type { ServerMessage } from "../src/protocol.js";
import { Room, type RoomOptions } from "../src/room.js";
import { PassPreferringAgent } from "../src/fallback-agent.js";

export class FakeConnection implements Connection {
  sent: ServerMessage[] = [];
  closed = false;
  send(msg: ServerMessage): void {
    this.sent.push(structuredClone(msg));
  }
  close(): void {
    this.closed = true;
  }
  last<T extends ServerMessage["t"]>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.sent.filter((m) => m.t === t).pop() as never;
  }
}

// deterministic room: seeded bots, seeded shuffles, tmp replay dir
export function testRoomOptions(replaysDir: string, over: Partial<RoomOptions> = {}): RoomOptions {
  let seedCounter = 1000;
  return {
    content: [baseSet],
    mode: "hidden-roles",
    characterPool: Object.values(CHARACTER),
    graceMs: 60_000,
    lingerMs: 60_000,
    replaysDir,
    botFactory: (seat) => new RandomAgent(7000 + seat),
    fallbackFactory: (seat) => new PassPreferringAgent(8000 + seat),
    randomSeed: () => seedCounter++,
    onClose: () => {},
    ...over,
  };
}

// answer every question the connection receives with a seeded random pick,
// until the room's game ends; mirrors what a scripted client does
export async function autoplay(room: Room, conn: FakeConnection, seed: number): Promise<void> {
  const rng = new RandomAgent(seed);
  let served = "";
  while (room.phase === "playing") {
    const v = conn.last("view")?.view;
    const q = v?.pending?.question;
    if (q && q.id !== served) {
      served = q.id;
      const a = await rng.decide(v!, q);
      room.handleAnswer(conn, a.questionId, a.optionId);
    }
    await Promise.resolve(); // let the drive loop advance
  }
}
