import { useEffect, useReducer, useRef, useState } from "react";
import type { ClientMessage, PlayerId, PlayerView, RoomPhase, ServerMessage } from "@opencards/server";
import { clearSession, connect, loadSession, type GameConnection } from "./ws.js";
import { Narrator } from "./narrate.js";
import { cardLabel, nameResolver } from "./context.js";
import { t } from "./labels.js";

export type Screen = "home" | "lobby" | "game" | "gameover" | "crashed" | "superseded";

export interface RoomInfo {
  phase: RoomPhase;
  seatCount: number;
  host: number;
  players: { seat: number; name: string; connected: boolean; bot: boolean }[];
}

export interface GameState {
  screen: Screen;
  code: string | null;
  seat: number | null;
  room: RoomInfo | null;
  view: PlayerView | null;
  submittedQuestionId: string | null;
  error: string | null;
}

export type Action =
  | ServerMessage
  | { t: "local-submitted"; questionId: string }
  | { t: "local-drop" }
  | { t: "local-reset" };

export const initialState: GameState = {
  screen: "home",
  code: null,
  seat: null,
  room: null,
  view: null,
  submittedQuestionId: null,
  error: null,
};

export const seatNames = (room: RoomInfo | null): Map<number, string> =>
  new Map((room?.players ?? []).map((p) => [p.seat, p.name]));

// room-state (RoomSeatInfo, keyed by seat index) is the only source of
// connected; the in-game view has no notion of it, so this must be threaded
// in from state.room alongside seatNames rather than derived from view.seats
export const seatConnected = (room: RoomInfo | null): Map<number, boolean> =>
  new Map((room?.players ?? []).map((p) => [p.seat, p.connected]));

export function reduce(s: GameState, a: Action): GameState {
  switch (a.t) {
    case "welcome":
      return { ...s, code: a.code, seat: a.seat, error: null, screen: s.screen === "home" ? "lobby" : s.screen };
    case "room-state": {
      const room: RoomInfo = { phase: a.phase, seatCount: a.seatCount, host: a.host, players: a.players };
      const screen: Screen =
        a.phase === "crashed" ? "crashed" : a.phase === "lobby" ? "lobby" : s.screen === "home" ? "lobby" : s.screen;
      return { ...s, room, screen };
    }
    case "view": {
      const qid = a.view.pending?.question?.id ?? null;
      return {
        ...s,
        view: a.view, // wholesale replacement, never merged
        screen: a.view.finished ? "gameover" : "game",
        submittedQuestionId: s.submittedQuestionId === qid ? s.submittedQuestionId : null,
        error: null,
      };
    }
    case "superseded":
      return { ...s, screen: "superseded" };
    case "error":
      // room-crashed is terminal: the server closes our socket next, so
      // park on the crashed screen (session clearing is useGame's job)
      return {
        ...s,
        error: a.message,
        submittedQuestionId: null,
        screen: a.code === "room-crashed" ? "crashed" : s.screen,
      };
    case "local-submitted":
      return { ...s, submittedQuestionId: a.questionId };
    case "local-drop":
      return { ...s, error: t("ui.connection-lost") };
    case "local-reset":
      return initialState;
    default:
      return s;
  }
}

// Narrator.nameOf is captured once at construction, but character names
// come from view.seats which the Narrator doesn't otherwise see per-call.
// Route nameOf through a mutable ref of the latest view (kept fresh by
// onMessage below) so every resolving line resolves against live seats —
// see narrate.ts's doc comment for why this indirection exists instead of
// passing a fixed name map.
function makeNarrator(latestView: { current: PlayerView | null }): Narrator {
  return new Narrator(cardLabel, (id: PlayerId) => {
    const v = latestView.current;
    return v ? nameResolver(v)(id) : id;
  });
}

// Thin hook: owns the connection, the reducer, and the narration log.
export function useGame(url: string) {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [log, setLog] = useState<string[]>([]);
  const connRef = useRef<GameConnection | null>(null);
  const latestViewRef = useRef<PlayerView | null>(null);
  const narratorRef = useRef(makeNarrator(latestViewRef));

  const onMessage = (m: ServerMessage): void => {
    if (m.t === "view") {
      latestViewRef.current = m.view;
      const lines = narratorRef.current.update(m.view);
      if (lines.length) setLog((prev) => [...prev, ...lines]);
    }
    if (m.t === "error" && m.code === "room-crashed") {
      clearSession(); // the room is gone; stop auto-resume from chasing it
    }
    dispatch(m);
  };

  const ensure = (resume: boolean): GameConnection => {
    connRef.current ??= connect({
      url,
      resume,
      onMessage,
      onDrop: () => {
        connRef.current = null; // next user action reconnects instead of queueing
        dispatch({ t: "local-drop" });
      },
    });
    return connRef.current;
  };

  useEffect(() => {
    if (loadSession()) ensure(true); // tab refresh: resume silently
    return () => {
      connRef.current?.close();
      connRef.current = null; // remount (StrictMode, react-refresh) reconnects
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // resume-if-session: after a drop this rejoins a still-live room; with
  // no stored session ws.ts opens plain (resume gates on session !== null)
  const send = (m: ClientMessage): void => ensure(true).send(m);
  return {
    state,
    log,
    create: (name: string, seatCount: number) => send({ t: "create-room", name, seatCount }),
    join: (name: string, code: string) => send({ t: "join-room", code, name }),
    start: () => send({ t: "start-game" }),
    answer: (questionId: string, optionId: string) => {
      send({ t: "answer", questionId, optionId });
      dispatch({ t: "local-submitted", questionId });
    },
    leave: () => {
      connRef.current?.close();
      connRef.current = null;
      latestViewRef.current = null;
      narratorRef.current = makeNarrator(latestViewRef);
      setLog([]);
      clearSession();
      dispatch({ t: "local-reset" });
    },
  };
}
