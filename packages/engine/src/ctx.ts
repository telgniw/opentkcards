import type { CardInstance, PlayerId, ZoneRef } from "./events.js";
import type { Game } from "./game.js";
import { player } from "./state.js";
import { shuffle } from "./rng.js";
import { seatDistance } from "./distance.js";
import { PlayLoopFrame } from "./play.js";
import { DiscardToLimitFrame } from "./turn.js";
import { ResponseWindowFrame, ChooseFrame } from "./respond.js";
import { DamageFrame } from "./damage.js";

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

export interface DamagePayload {
  source: PlayerId | null;
  target: PlayerId;
  amount: number; // mutable in before-damage-applied triggers
  applied: boolean; // true iff damage actually landed (after-damage seam)
}

export interface TriggerContext extends EffectContext {
  owner: PlayerId; // owner of the triggering skill
  damage?: DamagePayload;
  playedCard?: {
    player: PlayerId;
    card: CardInstance;
    targets: PlayerId[];
    // set on after-card-played when a before-card-played trigger cancelled
    // the card (moved it out of resolution before it resolved)
    cancelled?: boolean;
  };
  phase?: { player: PlayerId; phase: string };
  dying?: { player: PlayerId };
}

export interface PhaseContext extends EffectContext {
  playLoop(player: PlayerId): void;
  enforceHandLimit(player: PlayerId, limit: number): void;
}

// contentId: the content id (card/skill/mode) whose code receives this
// context; deferred frames (response windows, choices) carry it so a throw
// inside their callbacks is attributed to the registering content, not the
// engine.
export function makeEffectContext(
  g: Game,
  self: PlayerId,
  contentId: string,
): EffectContext {
  return {
    self,
    alivePlayers: () =>
      g.state.players.filter((p) => p.alive).map((p) => p.id),
    handOf: (id) => player(g.state, id).hand,
    hpOf: (id) => player(g.state, id).hp,
    distance: (from, to) => seatDistance(g.state, from, to),
    draw: (id, n) => drawCards(g, id, n),
    dealDamage: (target, amount, source) =>
      g._push(new DamageFrame(source ?? self, target, amount)),
    moveCards: (cards, from, to, reason) =>
      g._emit({ t: "cards-moved", cards, from, to, reason }),
    openResponseWindow: (opts) =>
      g._push(new ResponseWindowFrame(opts, contentId)),
    chooseOption: (id, prompt, choices, onChosen) =>
      g._push(new ChooseFrame(id, prompt, choices, onChosen, contentId)),
  };
}

export function makePhaseContext(
  g: Game,
  self: PlayerId,
  contentId: string,
): PhaseContext {
  return {
    ...makeEffectContext(g, self, contentId),
    playLoop: (id) => g._push(new PlayLoopFrame(id)),
    enforceHandLimit: (id, limit) => g._push(new DiscardToLimitFrame(id, limit)),
  };
}

export function drawCards(g: Game, id: PlayerId, n: number): void {
  for (let i = 0; i < n; i++) {
    if (g.state.draw.length === 0) {
      if (g.state.discard.length === 0) return; // no cards anywhere: draw fizzles
      const ids = g.state.discard.map((c) => c.instanceId);
      g._emit({
        t: "cards-moved",
        cards: ids,
        from: { zone: "discard" },
        to: { zone: "draw" },
        reason: "reshuffle",
      });
      // In-place ordering shuffle: sanctioned non-event mutation. Card
      // identity/conservation is untouched; determinism comes from state.rng.
      shuffle(g.state.rng, g.state.draw);
      g._emit({ t: "deck-reshuffled", count: ids.length });
    }
    // draw is non-empty here: either it already was, or the reshuffle refilled it
    const top = g.state.draw[g.state.draw.length - 1]!;
    g._emit({
      t: "cards-moved",
      cards: [top.instanceId],
      from: { zone: "draw" },
      to: { zone: "hand", owner: id },
      reason: "draw",
    });
  }
}
