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
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const o = parsed as Record<string, unknown>;
    return typeof o.code === "string" && typeof o.sessionToken === "string"
      ? { code: o.code, sessionToken: o.sessionToken }
      : null;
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
  // WebSocket.send throws while CONNECTING; queue until the handshake is done.
  let openNow = false;
  let queue: string[] = [];
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const open = (resuming: boolean): void => {
    ws = make(opts.url);
    ws.onopen = () => {
      const hello: ClientMessage = { t: "hello", protocolVersion: PROTOCOL_VERSION };
      ws.send(JSON.stringify(hello));
      if (resuming && session) {
        const resume: ClientMessage = { t: "resume", code: session.code, sessionToken: session.sessionToken };
        ws.send(JSON.stringify(resume));
      }
      openNow = true;
      for (const s of queue) ws.send(s);
      queue = [];
    };
    ws.onmessage = (ev) => {
      let m: ServerMessage;
      try {
        const parsed: unknown = JSON.parse(String(ev.data));
        if (typeof parsed !== "object" || parsed === null) {
          console.warn("unparsable server message");
          return;
        }
        m = parsed as ServerMessage;
      } catch {
        console.warn("unparsable server message");
        return;
      }
      if (!KNOWN.has(m.t)) {
        console.warn(`unknown server message: ${(m as { t: string }).t}`);
        return;
      }
      if (m.t === "welcome") {
        // fresh retry budget only once the server has accepted us; a raw
        // socket open against a rejecting server must not reset it
        attempts = 0;
        session = { code: m.code, sessionToken: m.sessionToken };
        try {
          storage()?.setItem(SESSION_KEY, JSON.stringify(session));
        } catch {
          /* best-effort */
        }
      }
      if (m.t === "superseded") {
        // another socket owns this session now; the server closes ours next,
        // and auto-resuming would steal the seat back
        closedByUs = true;
      }
      opts.onMessage(m);
    };
    ws.onclose = () => {
      openNow = false;
      if (closedByUs) return;
      attempts += 1;
      if (session && attempts < MAX_RETRIES) {
        retryTimer = setTimeout(() => {
          if (!closedByUs) open(true);
        }, retryMs);
      } else {
        opts.onDrop();
        closedByUs = true; // onDrop fires at most once
      }
    };
  };

  open(opts.resume && session !== null);
  return {
    send: (m) => {
      const s = JSON.stringify(m);
      if (openNow) ws.send(s);
      else queue.push(s);
    },
    close: () => {
      closedByUs = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      ws.close();
    },
  };
}
