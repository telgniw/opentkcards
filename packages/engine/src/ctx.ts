import type { CardInstance, PlayerId, Suit, ZoneRef } from "./events.js";
import type { Game } from "./game.js";
import type { GameState } from "./state.js";
import type { QuestionContext } from "./questions.js";
import { player } from "./state.js";
import { rngInt, shuffle } from "./rng.js";
import { effectiveDistance, attackRange } from "./distance.js";
import { effectiveSuit } from "./suit.js";
import { stateReaders } from "./readers.js";
import { CardPlayFrame, PlayLoopFrame } from "./play.js";
import { DiscardToLimitFrame } from "./turn.js";
import { ResponseWindowFrame, ChooseFrame } from "./respond.js";
import { DamageFrame } from "./damage.js";
import { JudgmentFrame } from "./judgment.js";

export interface EffectContext {
  readonly self: PlayerId;
  alivePlayers(): PlayerId[];
  handOf(player: PlayerId): readonly Readonly<CardInstance>[];
  equipmentOf(player: PlayerId): readonly Readonly<CardInstance>[];
  hpOf(player: PlayerId): number;
  distance(from: PlayerId, to: PlayerId): number;
  // Effective attack range (base 1, overridden by the max weapon/skill
  // attackRange contribution) — mirrors RulesQuery.attackRange (query.ts);
  // content reads distance/range through this facade, never the raw
  // distance.ts functions directly (see index.ts's export note). First
  // consumer: base-set's attack-divert (the diverter), gating her own reach
  // when picking a legal new target for a redirected attack.
  attackRange(player: PlayerId): number;
  // suit as read through owner's active modifiers (StatModifiers.suitOverride,
  // e.g. base-set's spades-as-hearts); falls through to card.suit when no
  // override matches. For a judgment card, pass the JUDGING player as owner
  // — never the card's original holder — see JudgmentPayload below.
  effectiveSuit(owner: PlayerId, card: Readonly<CardInstance>): Suit;
  draw(player: PlayerId, n: number): void;
  dealDamage(
    target: PlayerId,
    amount: number,
    opts?: { source?: PlayerId; card?: CardInstance },
  ): void;
  // Pushes a JudgmentFrame (judgment.ts): reveals the top draw card into
  // resolution (cards-moved reason = opts.reason; reuses draw's
  // reshuffle-on-empty behavior; fizzles silently — no events, onVerdict
  // never runs — if draw AND discard are both empty), fires
  // on-judgment-revealed, hands the CURRENT judgment card to opts.onVerdict,
  // fires after-judgment, then discards whatever is still in the judgment
  // slot (a claim skill may already have moved it to a hand). See
  // JudgmentPayload for the modify/claim extension point later tasks use.
  judge(opts: {
    reason: string;
    onVerdict: (card: Readonly<CardInstance>) => void;
  }): void;
  moveCards(cards: number[], from: ZoneRef, to: ZoneRef, reason: string): void;
  // Marks `target` as unable to respond to the play CURRENTLY mid-resolution
  // (e.g. no dodge window at all for them) — valid only while a
  // CardPlayFrame for that play is still on the stack; throws otherwise
  // (an ordinary Error, same style as ctx.equip's zone check — it propagates
  // through whatever guardContent wrapper is active at the call site).
  // Base-set's judgment-no-dodge (horseman) is the first caller.
  lockResponse(target: PlayerId): void;
  // Whether `target` is locked out of responding to the play currently on
  // the stack. Unlike the write side above, a missing play is not an error
  // here — false is the sane default for a query. Content whose response
  // window must skip a locked target (base-set's attack resolve) reads this
  // before calling openResponseWindow.
  isResponseLocked(target: PlayerId): boolean;
  // Rewrites `card`'s target list for the play CURRENTLY mid-resolution:
  // replaces `from` with `to`, both on the CardPlayFrame still on the stack
  // (play.ts's CardPlayFrame.retarget — so the RESOLVE stage that runs next
  // acts on the new target) and in state.resolutionMeta (so a
  // ResolvingCardView reflects it too), via the play-retargeted event
  // (events.ts). Valid only while a CardPlayFrame for `card` is still on the
  // stack; throws otherwise (same posture as lockResponse above). `from`
  // must be a CURRENT target of that play. Base-set's attack-divert (the
  // diverter) is the first caller — see CardPlayFrame.retarget for the
  // single-firing-per-play ruling this enables for a chained divert.
  retargetPlay(card: number, from: PlayerId, to: PlayerId): void;
  // The CardInstance currently sitting in the resolution zone at this id, or
  // undefined once it has moved elsewhere. inResolution mirrors this as a
  // plain existence check; content that needs to REPORT the card itself
  // (e.g. a question context naming the judgment card under replacement)
  // uses this instead.
  resolutionCard(instanceId: number): Readonly<CardInstance> | undefined;
  // Retrieves the live, current target list for the play currently mid-resolution.
  currentTargets(instanceId: number): PlayerId[] | undefined;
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
  // Raw role id from state, regardless of public/hidden status (null when
  // the mode assigns no role, or none yet) — the engine is omniscient, so
  // this reads straight through; content must use it only for MECHANICS
  // (e.g. a trigger's when-gate), never to decide what to show a player.
  // Deliberately absent from RulesQuery (query.ts): a target/playable
  // filter built on it could leak a hidden role to another player through
  // which options turn out legal. Safe here because a trigger's `when`
  // always runs for the skill OWNER, who already knows their own role
  // regardless of its public/hidden status (e.g. base-set's lord-guard,
  // gated on the OWNER's own leader-ness — see readers.ts).
  roleOf(player: PlayerId): string | null;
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
  // Content-meaningful tag for what this window demands (e.g. base-set's
  // attack sets "dodge"); the engine treats it opaquely — it is carried
  // untouched into the on-response-demanded seam (see RespondDemandPayload
  // below) for a delegation skill (e.g. base-set's lord-guard) to key its
  // `when` on. Omit for a window that is not delegatable.
  demand?: string;
  // cards-moved reason for a SATISFIED contribution (the responder's own
  // play, or an externally-satisfied one — see satisfy below); default
  // "response". A delegation skill's own sub-poll sets a dedicated reason
  // (base-set's lord-guard uses "guard-response") so the event log can tell
  // a volunteered contribution apart from the asked player's own play.
  reason?: string;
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

// Mutable payload shared BY REFERENCE across a JudgmentFrame's two seams
// (on-judgment-revealed, after-judgment) — the DamagePayload idiom. `card` is
// this judgment's CURRENT card, tracked by instanceId rather than a cached
// CardInstance: the frame always re-resolves it from state.resolution, never
// a stale reference. This is the sole extension point later tasks need:
//   - a modify skill (Task 5) moves the old card out of resolution, moves a
//     replacement in, then reassigns `judgment.card` to the new instanceId;
//     the frame's next stage picks up the swap automatically.
//   - a claim skill (Task 6) moves the card at `judgment.card` out of
//     resolution (e.g. into a hand); the frame's final discard-move finds
//     nothing left in resolution and simply skips it.
export interface JudgmentPayload {
  player: PlayerId; // the player whose judgment this is (the JUDGING player)
  card: number; // instanceId of the card currently in the judgment slot
  // Suit-read contract: onVerdict/on-judgment-revealed/after-judgment content
  // that inspects this card's suit must go through
  // ctx.effectiveSuit(judgment.player, card) instead of reading card.suit
  // directly, so a suit-override modifier (StatModifiers.suitOverride) owned
  // by the JUDGING player — e.g. base-set's spades-as-hearts — applies to
  // judgment cards exactly as it does to that player's hand cards. The
  // engine hands onVerdict the raw CardInstance; it cannot rewrite content's
  // reads, so this is a documented contract, not an enforced one.
}

// Payload for on-response-demanded — fired by ResponseWindowFrame
// (respond.ts) right before it is about to ask `to`, once per ask attempt
// (each still-needed card, re-fired at the next responder after a pass;
// never fired for a responder skipped as already-dead — an auto-skip path
// never reaches this seam). `demand` is ResponseWindowOptions.demand
// carried through untouched — opaque to the engine, meaningful only to
// content (e.g. base-set's attack sets "dodge"), and undefined for a
// window that set no tag.
// `accept` is the SAME predicate the outer window uses, so a delegation
// skill's own sub-poll (a nested openResponseWindow call) accepts exactly
// what the outer window would have.
//
// `satisfy` is the engine-internal completion hook: call it with an
// externally-obtained contribution (already moved to discard by the
// caller — e.g. a nested sub-poll's own onPlayed) to mark the CURRENT ask
// answered for `to`, exactly as if `to` had played it themselves — see
// ResponseWindowFrame.satisfyExternally in respond.ts. It is reachable only
// through this one payload (never a standing EffectContext method), so it
// stays scoped to whichever skill's effect is handed this specific firing.
// Meaningful only from within a skill bound to this timing point. Once the
// window has completed (its onPlayed or onAllDeclined already ran), any
// further satisfy call is IGNORED — a stale or double call is a no-op, so
// the window's completion callbacks fire exactly once.
export interface RespondDemandPayload {
  to: PlayerId;
  demand?: string;
  count: number; // cards still needed from `to` as of this firing
  accept: (card: CardInstance) => boolean;
  satisfy: (cards: readonly CardInstance[]) => void;
}

export interface TriggerContext extends EffectContext {
  owner: PlayerId; // owner of the triggering skill
  damage?: DamagePayload;
  respond?: RespondDemandPayload;
  playedCard?: {
    player: PlayerId;
    card: Readonly<CardInstance>;
    targets: PlayerId[];
    // set on after-card-played when a before-card-played trigger cancelled
    // the card (moved it out of resolution before it resolved)
    cancelled?: boolean;
  };
  dying?: { player: PlayerId };
  // on-judgment-revealed / after-judgment: see JudgmentPayload
  judgment?: JudgmentPayload;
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
    attackRange: (p) => attackRange(g.state, g.registry, p),
    effectiveSuit: (owner, card) => effectiveSuit(g.state, g.registry, owner, card),
    draw: (id, n) => drawCards(g, id, n),
    dealDamage: (target, amount, opts) =>
      g._push(new DamageFrame(opts?.source ?? self, target, amount, opts?.card)),
    judge: (opts) =>
      g._push(new JudgmentFrame(self, opts.reason, opts.onVerdict, contentId)),
    moveCards: (cards, from, to, reason) =>
      g._emit({ t: "cards-moved", cards, from, to, reason }),
    lockResponse: (target) => {
      const frame = currentPlayFrame(g);
      if (!frame)
        throw new Error("lockResponse: no card play on the stack to lock a response for");
      frame.responseLocked.add(target);
    },
    isResponseLocked: (target) => currentPlayFrame(g)?.responseLocked.has(target) ?? false,
    retargetPlay: (card, from, to) => {
      const frame = currentPlayFrame(g);
      if (!frame)
        throw new Error("retargetPlay: no card play on the stack to retarget");
      frame.retarget(card, from, to);
      g._emit({ t: "play-retargeted", card, from, to });
    },
    resolutionCard: (instanceId) =>
      g.state.resolution.find((c) => c.instanceId === instanceId),
    currentTargets: (instanceId) => {
      const frame = currentPlayFrame(g);
      if (frame && frame.card === instanceId) return [...frame.targets];
      return undefined;
    },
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
    roleOf: readers.roleOf,
  };
}

// Top-down search of the frame stack for the CardPlayFrame belonging to the
// play currently mid-resolution. lockResponse/isResponseLocked route through
// this rather than threading a frame reference through TriggerData, since
// they must work from however deep an on-card-targeted -> judge -> verdict
// trigger chain has nested above the CardPlayFrame itself (content only ever
// plays cards via PlayLoopFrame, so at most one CardPlayFrame is ever on the
// stack at a time).
function currentPlayFrame(g: Game): CardPlayFrame | undefined {
  return g._findFrame((f): f is CardPlayFrame => f instanceof CardPlayFrame);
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

// Ensures state.draw has at least one card on top, reshuffling the discard
// pile into it first if draw is currently empty (same cards-moved +
// deck-reshuffled events drawCards has always emitted for this case).
// Returns false iff draw AND discard are both empty — nothing anywhere to
// give; callers must fizzle rather than fabricate a card. Shared primitive:
// drawCards and JudgmentFrame's reveal step both call this so the
// reshuffle-on-empty behavior lives in exactly one place.
export function ensureDrawAvailable(g: Game): boolean {
  if (g.state.draw.length > 0) return true;
  if (g.state.discard.length === 0) return false;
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
  return true;
}

export function drawCards(g: Game, id: PlayerId, n: number): void {
  for (let i = 0; i < n; i++) {
    if (!ensureDrawAvailable(g)) return; // no cards anywhere: draw fizzles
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
