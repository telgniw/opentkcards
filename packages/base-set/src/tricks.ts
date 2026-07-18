import type {
  CardDef,
  CardInstance,
  EffectContext,
  PlayerId,
  QuestionContext,
} from "@opencards/engine";
import { CARD, SKILL } from "./ids.js";
import { COPIES } from "./deck.js";
import { ctxHasSkill, queryHasSkill } from "./characters.js";
import { fromAnchor } from "./order.js";

// Negation guard: each played trick-negate swaps resolve/negated and opens a
// window over the negation itself. Odd count voids, even restores. Stack
// depth grows with chain length (engine cap 64 bounds cancel wars).
// subject: display-only context for the window — the card being contested;
// the nested window's subject is the negate just played (already in the
// discard pile, which is why the engine cannot derive it).
export function negatable(ctx: EffectContext, subject: QuestionContext, effect: () => void): void {
  contested(ctx, subject, effect, () => {});
}

export function contested(
  ctx: EffectContext,
  subject: QuestionContext,
  resolve: () => void,
  negated: () => void,
): void {
  ctx.openResponseWindow({
    responders: aliveFromSelf(ctx),
    accept: (c) => c.defId === CARD.trickNegate,
    prompt: "q.respond-negate",
    context: subject,
    onPlayed: (by, cards) =>
      contested(ctx, { card: { ...cards[0]! }, source: by }, negated, resolve),
    onAllDeclined: resolve,
  });
}

// Zone pick over a target: hand as one blind option plus each equipment card
// as an exact option. Runs cb with the chosen instance and its source zone.
// trick: the resolving card this pick belongs to, for the question context.
function pickTargetCard(
  ctx: EffectContext,
  trick: CardInstance,
  target: PlayerId,
  cb: (card: CardInstance, from: { zone: "hand" | "equipment"; owner: PlayerId }) => void,
): void {
  const hand = ctx.handOf(target);
  const equipment = ctx.equipmentOf(target);
  const choices = [
    ...(hand.length > 0 ? [{ id: "hand", label: "zone.hand" }] : []),
    ...equipment.map((c) => ({ id: `equip:${c.instanceId}`, label: `card.${c.defId}` })),
  ];
  if (choices.length === 0) return; // nothing to take: clean no-op
  ctx.chooseOption(
    ctx.self,
    "q.pick-zone",
    choices,
    (id) => {
      if (id === "hand") {
        const card = ctx.randomHandCard(target);
        if (card) cb(card, { zone: "hand", owner: target });
        return;
      }
      const instanceId = Number(id.slice("equip:".length));
      const card = ctx.equipmentOf(target).find((c) => c.instanceId === instanceId);
      if (card) cb(card, { zone: "equipment", owner: target });
    },
    { card: trick, source: ctx.self, targets: [target] },
  );
}

// Alternating attack exchange. current must play (double demand when the
// OPPONENT holds double-response); on failure current takes 1 from other.
function duelRound(
  ctx: EffectContext,
  duelCard: CardInstance,
  current: PlayerId,
  other: PlayerId,
): void {
  ctx.openResponseWindow({
    responders: [current],
    accept: (c) => c.defId === CARD.attack,
    count: ctxHasSkill(ctx, other, SKILL.doubleResponse) ? 2 : 1,
    prompt: "q.duel-attack",
    context: { card: duelCard, source: other, targets: [current] },
    onPlayed: () => duelRound(ctx, duelCard, other, current),
    onAllDeclined: () => ctx.dealDamage(current, 1, { source: other, card: duelCard }),
  });
}

// Seat-ordered sweep with a per-target negation window (classic: a negate
// voids only the current target's portion; the sweep continues).
function sweep(
  ctx: EffectContext,
  card: CardInstance,
  queue: PlayerId[],
  respondWith: string,
): void {
  const target = queue[0];
  if (target === undefined) return;
  const rest = queue.slice(1);
  const proceedRest = () => sweep(ctx, card, rest, respondWith);
  contested(
    ctx,
    { card, source: ctx.self, targets: [target] },
    () =>
      ctx.openResponseWindow({
        responders: [target],
        accept: (c) => c.defId === respondWith,
        prompt: `q.respond-${respondWith}`,
        context: { card, source: ctx.self, targets: [target] },
        // demand mirrors respondWith (CARD.dodge/CARD.attack are literally
        // "dodge"/"attack"): the ranged sweep's per-target window now reaches
        // the on-response-demanded seam exactly like a plain attack's dodge
        // demand does, so lord-guard (skills.ts) engages for it too; the
        // melee sweep's "attack" tag is unconsumed today but is the seam a
        // future attack-delegation skill would bind to.
        demand: respondWith,
        onPlayed: proceedRest,
        onAllDeclined: () => {
          // continuation first: the DamageFrame then lands on top (LIFO) and
          // fully resolves (damage, rescue, death, verdict) before the next
          // portion's windows are presented
          proceedRest();
          ctx.dealDamage(target, 1, { card });
        },
      }),
    proceedRest,
  );
}

// self can be dead by resolve time (a before-card-played trigger can kill
// the caster); fromAnchor's not-found fallback already returns raw seat
// order in that case — self is already absent from the alive list.
function othersInSeatOrder(ctx: EffectContext): PlayerId[] {
  return fromAnchor(ctx.alivePlayers(), ctx.self, true);
}

// Alive players in turn order starting at the caster (== the current turn
// player for on-turn tricks). Nullification is asked from the turn player,
// not seat-0. self absent (already dead) falls back to raw alive order.
function aliveFromSelf(ctx: EffectContext): PlayerId[] {
  return fromAnchor(ctx.alivePlayers(), ctx.self);
}

export const tricks: CardDef[] = [
  {
    id: CARD.trickNegate,
    kind: "trick",
    copies: COPIES[CARD.trickNegate]!,
    targets: { count: 0 },
    playableWhen: () => false, // response-only
    resolve: () => {},
  },
  {
    id: CARD.drawTwo,
    kind: "trick",
    copies: COPIES[CARD.drawTwo]!,
    targets: { count: 0 },
    resolve: (ctx, _t, card) =>
      negatable(ctx, { card, source: ctx.self }, () => ctx.draw(ctx.self, 2)),
  },
  {
    id: CARD.forcedDiscard,
    kind: "trick",
    copies: COPIES[CARD.forcedDiscard]!,
    targets: { count: 1 },
    resolve: (ctx, targets, card) =>
      negatable(ctx, { card, source: ctx.self, targets: [...targets] }, () =>
        pickTargetCard(ctx, card, targets[0]!, (c, from) =>
          ctx.moveCards([c.instanceId], from, { zone: "discard" }, "forced-discard"),
        ),
      ),
  },
  {
    id: CARD.cardTheft,
    kind: "trick",
    copies: COPIES[CARD.cardTheft]!,
    targets: {
      count: 1,
      filter: (q, source, cand) =>
        queryHasSkill(q, source, SKILL.unlimitedTrickRange) ||
        q.distance(source, cand) <= 1,
    },
    resolve: (ctx, targets, card) =>
      negatable(ctx, { card, source: ctx.self, targets: [...targets] }, () =>
        pickTargetCard(ctx, card, targets[0]!, (c, from) =>
          ctx.moveCards([c.instanceId], from, { zone: "hand", owner: ctx.self }, "theft"),
        ),
      ),
  },
  {
    id: CARD.duel,
    kind: "trick",
    copies: COPIES[CARD.duel]!,
    targets: { count: 1 },
    resolve: (ctx, targets, card) =>
      negatable(ctx, { card, source: ctx.self, targets: [...targets] }, () =>
        duelRound(ctx, card, targets[0]!, ctx.self),
      ),
  },
  {
    id: CARD.massAttackMelee,
    kind: "trick",
    copies: COPIES[CARD.massAttackMelee]!,
    targets: { count: 0 },
    resolve: (ctx, _t, card) => sweep(ctx, card, othersInSeatOrder(ctx), CARD.attack),
  },
  {
    id: CARD.massAttackRanged,
    kind: "trick",
    copies: COPIES[CARD.massAttackRanged]!,
    targets: { count: 0 },
    resolve: (ctx, _t, card) => sweep(ctx, card, othersInSeatOrder(ctx), CARD.dodge),
  },
];
