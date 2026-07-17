import type { CardInstance, PlayerId } from "./events.js";
import type { Question } from "./questions.js";
import type { GameState } from "./state.js";

export interface SeatView {
  player: PlayerId;
  seat: number; // explicit: agents must not depend on array order
  character: { id: string; maxHp: number; faction: string };
  hp: number;
  maxHp: number;
  alive: boolean;
  handCount: number;
  equipment: CardInstance[];
  delayed: CardInstance[];
  role: string | null; // own role, revealed roles, or every role once finished; null when hidden
}

export interface ResolvingCardView {
  card: CardInstance;
  // null: the card entered resolution without a play (engine-moved; e.g. a
  // future delayed-trick judgment flip) — today every entry has attribution
  playedBy: PlayerId | null;
  targets: PlayerId[];
}

export interface PlayerView {
  you: PlayerId;
  seats: SeatView[];
  yourHand: CardInstance[];
  resolution: ResolvingCardView[];
  drawPileCount: number;
  discardPile: CardInstance[];
  turn: { active: PlayerId; phase: string } | null;
  pending: { to: PlayerId; question: Question | null } | null;
  finished: boolean;
  winners: PlayerId[];
}

export function buildView(
  s: GameState,
  you: PlayerId,
  pending: Question | null,
): PlayerView {
  const me = s.players.find((p) => p.id === you);
  if (!me) throw new Error(`unknown player ${you}`);
  return {
    you,
    seats: s.players.map((p) => ({
      player: p.id,
      seat: p.seat,
      character: { ...p.character },
      hp: p.hp,
      maxHp: p.maxHp,
      alive: p.alive,
      handCount: p.hand.length,
      equipment: p.equipment.map((c) => ({ ...c })),
      delayed: p.delayed.map((c) => ({ ...c })),
      role:
        s.finished || p.id === you || (p.role?.revealed ?? false)
          ? p.role?.id ?? null
          : null,
    })),
    yourHand: me.hand.map((c) => ({ ...c })),
    resolution: s.resolution.map((c) => {
      const meta = s.resolutionMeta[c.instanceId];
      return {
        card: { ...c },
        playedBy: meta?.playedBy ?? null,
        targets: meta ? [...meta.targets] : [],
      };
    }),
    drawPileCount: s.draw.length,
    discardPile: s.discard.map((c) => ({ ...c })),
    // explicit, not { ...s.turn }: spread would alias the live playPhaseUses/
    // playPhasePlays Records into the view (the declared type hides this)
    turn: s.turn ? { active: s.turn.active, phase: s.turn.phase } : null,
    pending: pending
      ? {
          to: pending.to,
          // structuredClone, not the live reference: submit validates against
          // the engine's own options array, so handing it out would let an
          // agent forge options and bypass the legality whitelist
          question: pending.to === you ? structuredClone(pending) : null,
        }
      : null,
    finished: s.finished,
    winners: [...s.winners],
  };
}
