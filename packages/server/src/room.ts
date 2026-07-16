import {
  Game,
  makeArtifact,
  seedRng,
  shuffle,
  type Agent,
  type Command,
  type ContentModule,
  type GameConfig,
  type PlayerId,
} from "@opencards/engine";
import type { Connection } from "./connection.js";
import type { RoomPhase, RoomSeatInfo, ServerMessage } from "./protocol.js";
import { SocketAgent } from "./socket-agent.js";
import { newToken } from "./session.js";
import { writeReplay } from "./replay-store.js";

export interface RoomOptions {
  content: ContentModule[];
  mode: string;
  characterPool: string[]; // must hold >= seatCount entries
  graceMs: number;
  lingerMs: number;
  replaysDir: string;
  botFactory: (seat: number) => Agent;
  fallbackFactory: (seat: number) => Agent;
  randomSeed: () => number; // uint32 entropy for shuffles and the game seed
  onClose: (room: Room) => void;
}

interface Member {
  name: string;
  token: string;
  conn: Connection | null;
  agent: SocketAgent | null; // set at start
  playerId: PlayerId | null; // seat-N, set at start
}

interface SeatAssignment {
  name: string;
  bot: boolean;
  member: Member | null;
  agent: Agent;
}

export class Room {
  phase: RoomPhase = "lobby";
  // resolves when the drive loop ends (finished or crashed); lobby: resolved
  done: Promise<void> = Promise.resolve();

  private members: Member[] = []; // join order; members[0] is host
  private seats = new Map<PlayerId, SeatAssignment>();
  private game: Game | null = null;
  private config: GameConfig | null = null;
  private commands: Command[] = [];
  private lingerTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly code: string,
    readonly seatCount: number,
    private opts: RoomOptions,
  ) {}

  join(name: string, conn: Connection): { seat: number; token: string } | { error: "room-full" | "wrong-phase" } {
    if (this.members.some((m) => m.conn === conn))
      return { error: "wrong-phase" }; // one seat per connection; rejoining your own room is meaningless
    if (this.phase !== "lobby") return { error: "wrong-phase" };
    if (this.members.length >= this.seatCount) return { error: "room-full" };
    // duplicate lobby names are indistinguishable to other players; suffix
    // repeats so "player", "player-2", "player-3", ... are unique in-room
    const taken = new Set(this.members.map((m) => m.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name}-${i}`;
    const m: Member = { name: unique, token: newToken(), conn, agent: null, playerId: null };
    this.members.push(m);
    this.broadcastRoomState();
    return { seat: this.members.length - 1, token: m.token };
  }

  resume(token: string, conn: Connection): { seat: number } | { error: "bad-token" } {
    const m = this.members.find((x) => x.token === token);
    if (!m) return { error: "bad-token" };
    if (m.conn) {
      m.conn.send({ t: "superseded" });
      m.conn.close();
    }
    m.conn = conn;
    m.agent?.onResume();
    this.broadcastRoomState();
    // playing OR finished: a client resuming after the fallback finished the
    // game still needs the outcome view (the room lingers for exactly this)
    if (this.game && m.playerId)
      conn.send({ t: "view", view: this.game.viewFor(m.playerId) });
    return { seat: this.seatOf(m) };
  }

  disconnect(conn: Connection): void {
    const m = this.members.find((x) => x.conn === conn);
    if (!m) return;
    m.conn = null;
    m.agent?.onDisconnect();
    if (this.phase === "lobby") {
      if (this.members[0] === m) {
        this.close();
        return;
      }
      this.members.splice(this.members.indexOf(m), 1);
    }
    this.broadcastRoomState();
  }

  startGame(conn: Connection): { error?: "not-host" | "wrong-phase" } {
    if (this.phase !== "lobby") return { error: "wrong-phase" };
    if (this.members[0]?.conn !== conn) return { error: "not-host" };
    this.phase = "playing";

    // shuffle humans + bot fillers together across seats: the mode puts the
    // revealed leader in seat 0, so join order must not decide who that is
    const rng = seedRng(this.opts.randomSeed());
    const slots: (Member | null)[] = [
      ...this.members,
      ...Array.from({ length: this.seatCount - this.members.length }, () => null),
    ];
    shuffle(rng, slots);
    const pool = [...this.opts.characterPool];
    shuffle(rng, pool);

    const players = slots.map((_, seat) => ({ id: `seat-${seat}`, character: pool[seat]! }));
    slots.forEach((m, seat) => {
      const id = `seat-${seat}`;
      if (m === null) {
        this.seats.set(id, { name: `bot-${seat}`, bot: true, member: null, agent: this.opts.botFactory(seat) });
        return;
      }
      m.playerId = id;
      m.agent = new SocketAgent(this.opts.fallbackFactory(seat), this.opts.graceMs);
      // Defense-in-depth: unreachable under current lobby semantics (a guest
      // disconnect splices the member out, a host disconnect closes the
      // room), but if lobby disconnects ever keep the member's slot instead,
      // their seat must start on the grace timer rather than parked forever.
      if (!m.conn) m.agent.onDisconnect();
      this.seats.set(id, { name: m.name, bot: false, member: m, agent: m.agent });
    });

    this.config = {
      content: this.opts.content,
      mode: this.opts.mode,
      players,
      seed: this.opts.randomSeed(),
    };
    this.game = Game.create(this.config);
    this.broadcastRoomState();
    this.done = this.run();
    return {};
  }

  handleAnswer(conn: Connection, questionId: string, optionId: string): void {
    const m = this.members.find((x) => x.conn === conn);
    if (!m || this.phase !== "playing" || !m.agent) {
      conn.send({ t: "error", code: "wrong-phase", message: "no game is running for you" });
      return;
    }
    if (!m.agent.deliver(questionId, optionId))
      conn.send({ t: "error", code: "not-your-question", message: "no question is waiting on you" });
  }

  close(): void {
    if (this.lingerTimer) clearTimeout(this.lingerTimer);
    for (const m of this.members) {
      m.agent?.dispose();
      m.conn?.close();
    }
    this.opts.onClose(this);
  }

  private async run(): Promise<void> {
    const g = this.game!;
    let current: Command | null = null;
    try {
      this.pushViews();
      while (!g.finished && g.pending) {
        const q = g.pending;
        const seat = this.seats.get(q.to)!;
        const view = g.viewFor(q.to);
        const a = await seat.agent.decide(view, view.pending!.question!);
        const cmd: Command = { player: q.to, questionId: a.questionId, optionId: a.optionId };
        current = cmd;
        const r = g.submit(cmd);
        if (!r.ok) {
          // bots and the fallback pick from engine-enumerated options, so a
          // rejection can only be a stale/forged human answer. The fallback
          // also flows through this non-bot branch (inside SocketAgent), but
          // it always picks from q.options, so only a live human can
          // actually reach the rejection path.
          if (seat.bot) throw new Error(`bot answer rejected: ${r.error.code}`);
          seat.member?.conn?.send({ t: "error", code: r.error.code, message: "answer rejected" });
          continue; // same question stays pending; ask the seat again
        }
        this.commands.push(cmd);
        this.pushViews();
      }
      this.finish();
    } catch (e) {
      this.crash(e, current);
    }
  }

  private finish(): void {
    this.phase = "finished";
    try {
      writeReplay(this.opts.replaysDir, this.code, makeArtifact(this.config!, this.commands), [
        ...this.game!.eventLog,
      ]);
    } catch (e) {
      console.error(`replay write failed for room ${this.code}:`, e);
    }
    this.broadcastRoomState();
    this.lingerTimer = setTimeout(() => this.close(), this.opts.lingerMs);
  }

  private crash(e: unknown, cmd: Command | null): void {
    this.phase = "crashed";
    try {
      writeReplay(
        this.opts.replaysDir,
        `${this.code}-crashed`,
        { ...makeArtifact(this.config!, this.commands), crashCommand: cmd ?? undefined },
        [...this.game!.eventLog],
      );
    } catch (writeErr) {
      console.error(`crash replay write failed for room ${this.code}:`, writeErr);
    }
    for (const m of this.members)
      m.conn?.send({ t: "error", code: "room-crashed", message: String(e) });
    this.close();
  }

  private pushViews(): void {
    for (const m of this.members)
      if (m.conn && m.playerId)
        m.conn.send({ t: "view", view: this.game!.viewFor(m.playerId) });
  }

  private seatOf(m: Member): number {
    return m.playerId !== null
      ? Number(m.playerId.slice("seat-".length))
      : this.members.indexOf(m);
  }

  private broadcastRoomState(): void {
    const players: RoomSeatInfo[] =
      this.phase === "lobby"
        ? this.members.map((m, i) => ({ seat: i, name: m.name, connected: m.conn !== null, bot: false }))
        : [...this.seats.entries()]
            .map(([id, s]) => ({
              seat: Number(id.slice("seat-".length)),
              name: s.name,
              connected: s.bot || s.member!.conn !== null,
              bot: s.bot,
            }))
            .sort((a, b) => a.seat - b.seat);
    const msg: ServerMessage = {
      t: "room-state",
      phase: this.phase,
      seatCount: this.seatCount,
      // seatOf: lobby slot 0 before start, the host's shuffled seat after
      host: this.members[0] ? this.seatOf(this.members[0]) : 0,
      players,
    };
    for (const m of this.members) m.conn?.send(msg);
  }
}
