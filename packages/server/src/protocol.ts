import type { CommandErrorCode, PlayerView } from "@opencards/engine";

// Bumped at milestone granularity and equality-checked in the ws handler;
// both ends live in this repo, so no cross-version compatibility is kept.
// v2: the view payload gained PlayerView.resolution and Question.context
// (a wire-shape change of the "view" message).
// v3: SeatView.character gained faction.
export const PROTOCOL_VERSION = 3;

export type ClientMessage =
  | { t: "hello"; protocolVersion: number }
  | { t: "create-room"; name: string; seatCount: number }
  | { t: "join-room"; code: string; name: string }
  | { t: "resume"; code: string; sessionToken: string }
  | { t: "start-game" }
  | { t: "answer"; questionId: string; optionId: string };

export type RoomPhase = "lobby" | "playing" | "finished" | "crashed";

export interface RoomSeatInfo {
  seat: number; // lobby slot before start, engine seat after
  name: string;
  connected: boolean;
  bot: boolean;
}

// Layer boundary: protocol codes come from the server's own message
// handling; engine CommandErrorCodes pass through the same error channel
// when an answer is rejected. Overlapping-looking members (wrong-phase here
// vs the engine's game-finished) are intentional -- different layers.
export type ProtocolErrorCode =
  | "protocol-mismatch"
  | "hello-required"
  | "malformed-message"
  | "unknown-message"
  | "oversized-message"
  | "wrong-phase"
  | "unknown-room"
  | "room-full"
  | "bad-token"
  | "not-host"
  | "bad-seat-count"
  | "not-your-question"
  | "server-full"
  | "room-crashed"
  | "internal-error";

export type ServerMessage =
  | { t: "welcome"; sessionToken: string; code: string; seat: number }
  | { t: "room-state"; phase: RoomPhase; seatCount: number; host: number; players: RoomSeatInfo[] }
  | { t: "view"; view: PlayerView }
  | { t: "superseded" }
  | { t: "error"; code: ProtocolErrorCode | CommandErrorCode; message: string };

export type ParseResult =
  | { ok: true; msg: ClientMessage }
  | { ok: false; code: "malformed-message" | "unknown-message" };

// clients depend only on @opencards/server: the view/question types they
// render are part of the protocol surface, re-exported here
export type {
  CardInstance,
  PlayerId,
  PlayerView,
  Question,
  QuestionContext,
  QuestionOption,
  ResolvingCardView,
} from "@opencards/engine";

// Non-empty, length-capped string; the default 128 cap assumes engine
// question/option ids stay short.
const str = (v: unknown, max = 128): v is string =>
  typeof v === "string" && v.length >= 1 && v.length <= max;

// Contract: each accepted message is reconstructed from whitelisted fields,
// so unknown/extra fields are dropped and never reach the typed message --
// security hygiene at the trust boundary. The parser checks shape only:
// RANGE checks (seatCount 4-8) and protocol-version EQUALITY are policy,
// deferred to the ws handler.
export function parseClientMessage(raw: string): ParseResult {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return { ok: false, code: "malformed-message" };
  }
  if (typeof m !== "object" || m === null)
    return { ok: false, code: "malformed-message" };
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case "hello":
      return typeof o.protocolVersion === "number"
        ? { ok: true, msg: { t: "hello", protocolVersion: o.protocolVersion } }
        : { ok: false, code: "malformed-message" };
    case "create-room":
      return str(o.name, 24) && typeof o.seatCount === "number" && Number.isInteger(o.seatCount)
        ? { ok: true, msg: { t: "create-room", name: o.name, seatCount: o.seatCount } }
        : { ok: false, code: "malformed-message" };
    case "join-room":
      return str(o.code, 16) && str(o.name, 24)
        ? { ok: true, msg: { t: "join-room", code: o.code, name: o.name } }
        : { ok: false, code: "malformed-message" };
    case "resume":
      return str(o.code, 16) && str(o.sessionToken)
        ? { ok: true, msg: { t: "resume", code: o.code, sessionToken: o.sessionToken } }
        : { ok: false, code: "malformed-message" };
    case "start-game":
      return { ok: true, msg: { t: "start-game" } };
    case "answer":
      return str(o.questionId) && str(o.optionId)
        ? { ok: true, msg: { t: "answer", questionId: o.questionId, optionId: o.optionId } }
        : { ok: false, code: "malformed-message" };
    default:
      return { ok: false, code: "unknown-message" };
  }
}
