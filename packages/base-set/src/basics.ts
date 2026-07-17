import type { CardDef } from "@opencards/engine";
import { CARD, SKILL } from "./ids.js";
import { COPIES } from "./deck.js";
import { ctxHasSkill, queryHasSkill } from "./characters.js";

export const basics: CardDef[] = [
  {
    id: CARD.attack,
    kind: "basic",
    copies: COPIES[CARD.attack]!,
    targets: {
      count: 1,
      filter: (q, source, cand) => q.distance(source, cand) <= q.attackRange(source),
    },
    // once per play phase counts proactive uses only (ruling); reactive plays
    // in duels and sweeps are free. unlimited-attack lifts the limit.
    playableWhen: (q, p) =>
      q.usesThisPlayPhase(p, CARD.attack) === 0 ||
      queryHasSkill(q, p, SKILL.unlimitedAttack),
    resolve: (ctx, targets, card) => {
      const target = targets[0]!;
      // T7 (judgment-no-dodge, horseman): a red verdict on this very attack
      // locked the target out of dodging entirely — no window opens at all,
      // so e.g. the warlord's double-response demand is moot (there is no
      // demand to double); the attack lands as if no dodge had been played.
      if (ctx.isResponseLocked(target)) {
        ctx.dealDamage(target, 1, { card });
        return;
      }
      ctx.openResponseWindow({
        responders: [target],
        accept: (c) => c.defId === CARD.dodge,
        count: ctxHasSkill(ctx, ctx.self, SKILL.doubleResponse) ? 2 : 1,
        prompt: "q.respond-dodge",
        context: { card, source: ctx.self, targets: [target] },
        // "dodge": the content-meaningful tag the usurper's lord-guard skill
        // (on-response-demanded) keys its `when` on — see ctx.ts's
        // ResponseWindowOptions.demand
        demand: "dodge",
        onPlayed: () => {},
        onAllDeclined: () => ctx.dealDamage(target, 1, { card }),
      });
    },
  },
  {
    id: CARD.dodge,
    kind: "basic",
    copies: COPIES[CARD.dodge]!,
    targets: { count: 0 },
    playableWhen: () => false, // response-only
    resolve: () => {},
  },
  {
    id: CARD.heal,
    kind: "basic",
    copies: COPIES[CARD.heal]!,
    targets: { count: 0 },
    rescue: true,
    // wounded gate applies to proactive play only: the rescue window filters
    // by def.rescue and deliberately bypasses playableWhen, so a full-HP
    // holder can still rescue a dying ally.
    playableWhen: (q, p) => q.hpOf(p) < q.maxHpOf(p),
    resolve: (ctx) => ctx.heal(ctx.self, 1),
  },
];
