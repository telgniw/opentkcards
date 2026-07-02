import type { CardInstance, PlayerId, ZoneRef } from "./events.js";

export interface EffectContext {
  readonly self: PlayerId;
  alivePlayers(): PlayerId[];
  handOf(player: PlayerId): readonly CardInstance[];
  hpOf(player: PlayerId): number;
  distance(from: PlayerId, to: PlayerId): number;
  draw(player: PlayerId, n: number): void;
  dealDamage(target: PlayerId, amount: number, source?: PlayerId): void;
  moveCards(cards: number[], from: ZoneRef, to: ZoneRef, reason: string): void;
  openResponseWindow(opts: ResponseWindowOptions): void;
  chooseOption(
    player: PlayerId,
    prompt: string,
    choices: { id: string; label: string }[],
    onChosen: (id: string) => void,
  ): void;
}

export interface ResponseWindowOptions {
  responders: PlayerId[]; // asked in this order
  accept: (card: CardInstance) => boolean;
  prompt: string;
  onPlayed: (by: PlayerId, card: CardInstance) => void;
  onAllDeclined: () => void;
}

export interface DamageContext extends EffectContext {
  damage: { source: PlayerId | null; target: PlayerId; amount: number };
}

export interface TriggerContext extends EffectContext {
  owner: PlayerId; // owner of the triggering skill
  damage?: { source: PlayerId | null; target: PlayerId; amount: number };
  playedCard?: { player: PlayerId; card: CardInstance; targets: PlayerId[] };
  phase?: { player: PlayerId; phase: string };
  dying?: { player: PlayerId };
}

export interface PhaseContext extends EffectContext {
  playLoop(player: PlayerId): void;
  enforceHandLimit(player: PlayerId, limit: number): void;
}
