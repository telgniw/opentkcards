import type { CardDef, CardInstance, EffectContext, PlayerId } from "@opencards/engine";
import { CARD, SKILL } from "./ids.js";
import { COPIES } from "./deck.js";
import { queryHasSkill } from "./characters.js";

// Negation guard: each played trick-negate swaps resolve/negated and opens a
// window over the negation itself. Odd count voids, even restores. Stack
// depth grows with chain length (engine cap 64 bounds cancel wars).
export function negatable(ctx: EffectContext, effect: () => void): void {
  contested(ctx, effect, () => {});
}

export function contested(ctx: EffectContext, resolve: () => void, negated: () => void): void {
  ctx.openResponseWindow({
    responders: ctx.alivePlayers(),
    accept: (c) => c.defId === CARD.trickNegate,
    prompt: "q.respond-negate",
    onPlayed: () => contested(ctx, negated, resolve),
    onAllDeclined: resolve,
  });
}

// Zone pick over a target: hand as one blind option plus each equipment card
// as an exact option. Runs cb with the chosen instance and its source zone.
function pickTargetCard(
  ctx: EffectContext,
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
  ctx.chooseOption(ctx.self, "q.pick-zone", choices, (id) => {
    if (id === "hand") {
      const card = ctx.randomHandCard(target);
      if (card) cb(card, { zone: "hand", owner: target });
      return;
    }
    const instanceId = Number(id.slice("equip:".length));
    const card = ctx.equipmentOf(target).find((c) => c.instanceId === instanceId);
    if (card) cb(card, { zone: "equipment", owner: target });
  });
}

export const tricks: CardDef[] = [
  {
    id: CARD.trickNegate,
    type: "trick",
    copies: COPIES[CARD.trickNegate]!,
    targets: { count: 0 },
    playableWhen: () => false, // response-only
    resolve: () => {},
  },
  {
    id: CARD.drawTwo,
    type: "trick",
    copies: COPIES[CARD.drawTwo]!,
    targets: { count: 0 },
    resolve: (ctx) => negatable(ctx, () => ctx.draw(ctx.self, 2)),
  },
  {
    id: CARD.forcedDiscard,
    type: "trick",
    copies: COPIES[CARD.forcedDiscard]!,
    targets: { count: 1 },
    resolve: (ctx, targets) =>
      negatable(ctx, () =>
        pickTargetCard(ctx, targets[0]!, (card, from) =>
          ctx.moveCards([card.instanceId], from, { zone: "discard" }, "forced-discard"),
        ),
      ),
  },
  {
    id: CARD.cardTheft,
    type: "trick",
    copies: COPIES[CARD.cardTheft]!,
    targets: {
      count: 1,
      filter: (q, source, cand) =>
        queryHasSkill(q, source, SKILL.unlimitedTrickRange) ||
        q.distance(source, cand) <= 1,
    },
    resolve: (ctx, targets) =>
      negatable(ctx, () =>
        pickTargetCard(ctx, targets[0]!, (card, from) =>
          ctx.moveCards([card.instanceId], from, { zone: "hand", owner: ctx.self }, "theft"),
        ),
      ),
  },
];
