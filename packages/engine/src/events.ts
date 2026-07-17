export type PlayerId = string;
export type Suit = "spade" | "heart" | "club" | "diamond";

export interface CardInstance {
  instanceId: number;
  defId: string;
  suit: Suit;
  rank: number; // 1..13
}

export type ZoneRef =
  | { zone: "draw" }
  | { zone: "discard" }
  | { zone: "resolution" }
  | { zone: "hand" | "equipment" | "delayed"; owner: PlayerId };

import type { Question } from "./questions.js";

export type GameEvent =
  | { t: "game-started"; players: PlayerId[]; seed: number; mode: string }
  | { t: "turn-started"; player: PlayerId }
  | { t: "phase-started"; player: PlayerId; phase: string }
  | { t: "phase-ended"; player: PlayerId; phase: string }
  | {
      t: "cards-moved";
      cards: number[];
      from: ZoneRef;
      to: ZoneRef;
      reason: string;
    }
  | { t: "deck-reshuffled"; count: number }
  | {
      t: "card-played";
      player: PlayerId;
      card: number;
      defId: string;
      targets: PlayerId[];
    }
  // Replaces `from` with `to` in `card`'s resolutionMeta targets (state.ts's
  // applyEvent) — the replay/state truth half of a retarget; ctx.retargetPlay
  // (ctx.ts) emits this ALONGSIDE mutating the CardPlayFrame's own live
  // targets array (play.ts), so the two stay in lockstep. Base-set's
  // attack-divert (the diverter, T13) is the first content caller.
  | { t: "play-retargeted"; card: number; from: PlayerId; to: PlayerId }
  | { t: "question-asked"; question: Question }
  | { t: "answered"; player: PlayerId; questionId: string; optionId: string }
  | {
      t: "damage-applied";
      source: PlayerId | null;
      target: PlayerId;
      amount: number;
    }
  // hp is authoritative (the post-clamp value); delta records intent. hp can
  // never exceed maxHp — temporary-hp mechanics must raise maxHp instead.
  | { t: "hp-changed"; player: PlayerId; delta: number; hp: number }
  // role is informational (log readability); apply reveals the stored role
  | { t: "player-died"; player: PlayerId; role: string | null }
  | { t: "game-ended"; winners: PlayerId[]; reason: string };
