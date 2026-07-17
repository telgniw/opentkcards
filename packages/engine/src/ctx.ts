import type { CardInstance, PlayerId, ZoneRef } from "./events.js";
import type { Game } from "./game.js";
import type { GameState } from "./state.js";
import type { QuestionContext } from "./questions.js";
import { player } from "./state.js";
import { rngInt, shuffle } from "./rng.js";
import { effectiveDistance } from "./distance.js";
import { stateReaders } from "./readers.js";
import { PlayLoopFrame } from "./play.js";
import { DiscardToLimitFrame } from "./turn.js";
import { ResponseWindowFrame, ChooseFrame } from "./respond.js";
import { DamageFrame } from "./damage.js";

export interface EffectContext {
  readonly self: PlayerId;
  alivePlayers(): PlayerId[];
  handOf(player: PlayerId): readonly Readonly<CardInstance>[];
  equipmentOf(player: PlayerId): readonly Readonly<CardInstance>[];
  hpOf(player: PlayerId): number;
  distance(from: PlayerId, to: PlayerId): number;
  draw(player: PlayerId, n: number): void;
  dealDamage(
    target: PlayerId,
    amount: number,
    opts?: { source?: PlayerId; card?: CardInstance },
  ): void;
  moveCards(cards: number[], from: ZoneRef, to: ZoneRef, reason: string): void;
  openResponseWindow(opts: ResponseWindowOptions): void;
  chooseOption(
    player: PlayerId,
    prompt: string,
    choices: { id: string; label: string }[],
    onChosen: (id: string) => void,
    context?: QuestionContext,
  ): void;
  heal(player: PlayerId, amount: number): void;
  // deterministic blind pick from a hand; null when empty. Consumes state.rng.
  randomHandCard(player: PlayerId): CardInstance | null;
  // move an equipment card from resolution into self's matching slot,
  // discarding the current occupant of that slot first
  equip(card: CardInstance): void;
  // read helpers so trigger/effect code can express conditions without
  // touching state: character id, faction (public data, unlike role), max
  // hp, in-resolution check, and the play-phase counter (mirrors
  // RulesQuery.playsThisPlayPhase)
  characterOf(player: PlayerId): string;
  factionOf(player: PlayerId): string;
  maxHpOf(player: PlayerId): number;
  inResolution(instanceId: number): boolean;
  playsThisPlayPhase(player: PlayerId, defId: string): number;
}

export interface ResponseWindowOptions {
  responders: PlayerId[]; // asked in this order
  accept: (card: CardInstance) => boolean;
  // cards the CURRENT responder must play for the window to count as
  // answered (classic double-demand semantics). A partial contribution is
  // wasted: the cards stay discarded and the responder counts as declined.
  count?: number; // default 1
  prompt: string;
  // display-only context for the window's questions; the frame adds `needed`
  context?: QuestionContext;
  onPlayed: (by: PlayerId, cards: readonly CardInstance[]) => void;
  onAllDeclined: () => void;
}

export interface DamagePayload {
  source: PlayerId | null;
  target: PlayerId;
  // mutable in before-damage-applied triggers. Ruling: modifications stick to
  // the damage EVENT — a reduction applied before a redirect persists after
  // the damage moves; reductions accumulate and are never re-based.
  amount: number;
  applied: boolean; // true iff damage actually landed (after-damage seam)
  // the card whose resolution dealt this damage; carried for content that
  // claims or inspects the causing card
  card?: Readonly<CardInstance>;
  // set by a redirect trigger together with reassigning target; consumed by
  // content that reacts to redirection (companion draw riders)
  redirected?: { by: PlayerId };
}

export interface TriggerContext extends EffectContext {
  owner: PlayerId; // owner of the triggering skill
  damage?: DamagePayload;
  playedCard?: {
    player: PlayerId;
    card: Readonly<CardInstance>;
    targets: PlayerId[];
    // set on after-card-played when a before-card-played trigger cancelled
    // the card (moved it out of resolution before it resolved)
    cancelled?: boolean;
  };
  dying?: { player: PlayerId };
  // mutable payload for on-phase-start: setting skipped voids the phase body
  // (start/end events still pair; nothing inside the phase runs). Ruling:
  // last write wins within one pass — a later skill (seat order) may re-skip
  // or un-skip a phase an earlier skill already toggled.
  phase?: { id: string; player: PlayerId; skipped: boolean };
}

export interface PhaseContext extends EffectContext {
  playLoop(player: PlayerId): void;
  enforceHandLimit(player: PlayerId, limit: number): void;
}

// Handed to ModeDef.onDeath after the dead player's zones were discarded.
// `self` is bound to the DYING player, not an actor: every op must name its
// player explicitly (ctx.draw(killer, 3)); implicit-self ops — equip,
// dealDamage's default source — act as the corpse.
export interface DeathContext extends EffectContext {
  // raw state access mirrors mode.setup's privileges: modes own roles and
  // win conditions, which the filtered facade cannot express. Unlike setup
  // (which runs before the event log starts), onDeath runs mid-log: state is
  // READ-ONLY here by contract — never mutate it directly, all mutation goes
  // through the ctx ops and the events they emit.
  readonly state: GameState;
  // whoever dealt the killing blow; null for sourceless deaths. The killer
  // may already be DEAD when the hook runs: a deathrattle in the victim's
  // on-death queue can kill them before this cleanup frame reaches the mode.
  // Rewards must check aliveness, or the cards strand permanently in a
  // corpse's hand.
  readonly killer: PlayerId | null;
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
  const readers = stateReaders(g);
  return {
    self,
    alivePlayers: () =>
      g.state.players.filter((p) => p.alive).map((p) => p.id),
    handOf: (id) => player(g.state, id).hand,
    equipmentOf: (id) => player(g.state, id).equipment,
    hpOf: readers.hpOf,
    distance: (from, to) => effectiveDistance(g.state, g.registry, from, to),
    draw: (id, n) => drawCards(g, id, n),
    dealDamage: (target, amount, opts) =>
      g._push(new DamageFrame(opts?.source ?? self, target, amount, opts?.card)),
    moveCards: (cards, from, to, reason) =>
      g._emit({ t: "cards-moved", cards, from, to, reason }),
    openResponseWindow: (opts) =>
      g._push(new ResponseWindowFrame(opts, contentId)),
    chooseOption: (id, prompt, choices, onChosen, context) =>
      g._push(new ChooseFrame(id, prompt, choices, onChosen, contentId, context)),
    heal: (id, amount) => {
      const p = player(g.state, id);
      if (!p.alive || amount <= 0) return;
      const healed = Math.min(p.maxHp, p.hp + amount);
      if (healed === p.hp) return;
      g._emit({ t: "hp-changed", player: id, delta: healed - p.hp, hp: healed });
    },
    randomHandCard: (id) => {
      const hand = player(g.state, id).hand;
      if (hand.length === 0) return null;
      return hand[rngInt(g.state.rng, hand.length)]!;
    },
    equip: (card) => {
      const def = g.registry.card(card.defId);
      if (!def.slot) throw new Error(`equip: card ${card.defId} has no slot`);
      // pre-guard before ANY emit: a content bug (equipping a card that is
      // not mid-resolution) must fail before the unequip emit mutates state
      if (!g.state.resolution.some((c) => c.instanceId === card.instanceId))
        throw new Error(`equip: card ${card.defId} not in resolution`);
      const current = player(g.state, self).equipment.find(
        (c) => g.registry.card(c.defId).slot === def.slot,
      );
      if (current)
        g._emit({
          t: "cards-moved",
          cards: [current.instanceId],
          from: { zone: "equipment", owner: self },
          to: { zone: "discard" },
          reason: "unequip",
        });
      g._emit({
        t: "cards-moved",
        cards: [card.instanceId],
        from: { zone: "resolution" },
        to: { zone: "equipment", owner: self },
        reason: "equip",
      });
    },
    characterOf: readers.characterOf,
    factionOf: readers.factionOf,
    maxHpOf: readers.maxHpOf,
    inResolution: (instanceId) =>
      g.state.resolution.some((c) => c.instanceId === instanceId),
    playsThisPlayPhase: readers.playsThisPlayPhase,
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

export function makeDeathContext(
  g: Game,
  dead: PlayerId,
  killer: PlayerId | null,
  contentId: string,
): DeathContext {
  return { ...makeEffectContext(g, dead, contentId), state: g.state, killer };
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
