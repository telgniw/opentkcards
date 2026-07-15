import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from "@opencards/server";

const KNOWN = new Set(["welcome", "room-state", "view", "superseded", "error"]);
const SESSION_KEY = "opentkcards-session";
const MAX_RETRIES = 5;

interface StoredSession {
  code: string;
  sessionToken: string;
}

// sessionStorage is absent under node (unit and smoke tests) and can throw
// in privacy modes; treat it as best-effort.
const storage = (): Storage | null =>
  typeof sessionStorage === "undefined" ? null : sessionStorage;

export function loadSession(): StoredSession | null {
  try {
    const raw = storage()?.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    storage()?.removeItem(SESSION_KEY);
  } catch {
    /* best-effort */
  }
}

export interface ConnectOptions {
  url: string;
  resume: boolean; // resume a stored session on the first connection
  onMessage: (m: ServerMessage) => void;
  onDrop: () => void; // socket lost and resume exhausted or impossible
  makeSocket?: (url: string) => WebSocket; // test seam
  retryMs?: number; // test seam
}

export interface GameConnection {
  send(m: ClientMessage): void;
  close(): void;
}

export function connect(opts: ConnectOptions): GameConnection {
  const make = opts.makeSocket ?? ((u: string) => new WebSocket(u));
  const retryMs = opts.retryMs ?? 1000;
  let ws: WebSocket;
  let closedByUs = false;
  let session: StoredSession | null = loadSession();
  let attempts = 0;

  const open = (resuming: boolean): void => {
    ws = make(opts.url);
    ws.onopen = () => {
      attempts = 0;
      const hello: ClientMessage = { t: "hello", protocolVersion: PROTOCOL_VERSION };
      ws.send(JSON.stringify(hello));
      if (resuming && session) {
        const resume: ClientMessage = { t: "resume", code: session.code, sessionToken: session.sessionToken };
        ws.send(JSON.stringify(resume));
      }
    };
    ws.onmessage = (ev) => {
      let m: ServerMessage;
      try {
        m = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        console.warn("unparsable server message");
        return;
      }
      if (!KNOWN.has(m.t)) {
        console.warn(`unknown server message: ${(m as { t: string }).t}`);
        return;
      }
      if (m.t === "welcome") {
        session = { code: m.code, sessionToken: m.sessionToken };
        try {
          storage()?.setItem(SESSION_KEY, JSON.stringify(session));
        } catch {
          /* best-effort */
        }
      }
      opts.onMessage(m);
    };
    ws.onclose = () => {
      if (closedByUs) return;
      attempts += 1;
      if (session && attempts < MAX_RETRIES) {
        setTimeout(() => open(true), retryMs);
      } else {
        opts.onDrop();
      }
    };
  };

  open(opts.resume && session !== null);
  return {
    send: (m) => ws.send(JSON.stringify(m)),
    close: () => {
      closedByUs = true;
      ws.close();
    },
  };
}
