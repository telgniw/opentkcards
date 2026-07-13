import { newRoomCode } from "./session.js";

// what the registry needs from a room; Room (room.ts) satisfies it
export interface RegisteredRoom {
  code: string;
  close(): void;
}

export interface RegistryOptions {
  maxRooms: number;
  lobbyIdleMs: number;
}

export class RoomRegistry {
  private rooms = new Map<string, RegisteredRoom>();
  private expiry = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private opts: RegistryOptions) {}

  create<T extends RegisteredRoom>(make: (code: string) => T): T {
    if (this.rooms.size >= this.opts.maxRooms) throw new Error("server-full");
    let code = newRoomCode();
    // retry terminates fast: maxRooms (enforced above) is vastly smaller than the 31^5 code space
    while (this.rooms.has(code)) code = newRoomCode();
    const room = make(code);
    this.rooms.set(code, room);
    // a lobby that never starts expires; Room cancels this via markStarted
    this.expiry.set(code, setTimeout(() => {
      this.remove(code);
      room.close();
    }, this.opts.lobbyIdleMs));
    return room;
  }

  markStarted(code: string): void {
    const t = this.expiry.get(code);
    if (t) clearTimeout(t);
    this.expiry.delete(code);
  }

  get(code: string): RegisteredRoom | undefined {
    return this.rooms.get(code);
  }

  remove(code: string): void {
    this.markStarted(code); // clears any pending expiry timer
    this.rooms.delete(code);
  }

  // server shutdown: rooms clear their own linger timers in close(), and
  // close() calls back into remove() via onClose — iterate over a copy
  closeAll(): void {
    for (const room of [...this.rooms.values()]) room.close();
    for (const code of [...this.expiry.keys()]) this.markStarted(code);
    this.rooms.clear();
  }
}
