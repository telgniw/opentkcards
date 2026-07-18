import type { CardDef, SkillDef } from "@opencards/engine";
import { CARD, SKILL } from "./ids.js";
import { COPIES } from "./deck.js";

const equip: Pick<CardDef, "kind" | "targets" | "resolve"> = {
  kind: "equipment",
  targets: { count: 0 },
  resolve: (ctx, _t, card) => ctx.equip(card),
};

export const equipment: CardDef[] = [
  {
    id: CARD.weaponRange2,
    ...equip,
    copies: COPIES[CARD.weaponRange2]!,
    slot: "weapon",
    modifiers: { attackRange: 2 },
  },
  {
    id: CARD.armorBlackGuard,
    ...equip,
    copies: COPIES[CARD.armorBlackGuard]!,
    slot: "armor",
    grantsSkill: SKILL.blackGuard,
  },
  {
    id: CARD.mountPlusOne,
    ...equip,
    copies: COPIES[CARD.mountPlusOne]!,
    slot: "mount-defense",
    modifiers: { distanceFromOthers: 1 },
  },
  {
    id: CARD.mountMinusOne,
    ...equip,
    copies: COPIES[CARD.mountMinusOne]!,
    slot: "mount-offense",
    modifiers: { distanceToOthers: -1 },
  },
];

// Granted while armor-black-guard is worn; never on a character sheet.
// Voids by moving the attack out of resolution before it resolves — the
// wearer never sees a dodge window, and the attacker's use stays spent.
export const blackGuardSkill: SkillDef = {
  id: SKILL.blackGuard,
  triggers: [
    {
      at: "before-card-played",
      forced: true,
      when: (ctx) => {
        const pc = ctx.playedCard;
        if (pc === undefined) return false;
        const suit = ctx.effectiveSuit(pc.player, pc.card);
        const currentTargets = ctx.currentTargets(pc.card.instanceId) ?? pc.targets;
        return (
          pc.card.defId === CARD.attack &&
          (suit === "spade" || suit === "club") &&
          currentTargets.includes(ctx.owner) &&
          ctx.inResolution(pc.card.instanceId)
        );
      },
      effect: (ctx) =>
        ctx.moveCards(
          [ctx.playedCard!.card.instanceId],
          { zone: "resolution" },
          { zone: "discard" },
          "armor-void",
        ),
    },
    {
      at: "on-card-targeted",
      forced: true,
      when: (ctx) => {
        const pc = ctx.playedCard;
        if (pc === undefined) return false;
        const suit = ctx.effectiveSuit(pc.player, pc.card);
        const currentTargets = ctx.currentTargets(pc.card.instanceId) ?? pc.targets;
        return (
          pc.card.defId === CARD.attack &&
          (suit === "spade" || suit === "club") &&
          currentTargets.includes(ctx.owner) &&
          ctx.inResolution(pc.card.instanceId)
        );
      },
      effect: (ctx) =>
        ctx.moveCards(
          [ctx.playedCard!.card.instanceId],
          { zone: "resolution" },
          { zone: "discard" },
          "armor-void",
        ),
    },
  ],
};
