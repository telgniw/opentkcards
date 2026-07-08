import type { CharacterDef, EffectContext, PlayerId, RulesQuery } from "@opencards/engine";
import { CHARACTER, SKILL } from "./ids.js";

// Roster fills in across later tasks; helpers are used by cards from now on.
export const characters: CharacterDef[] = [
  { id: CHARACTER.usurper, maxHp: 4, skills: [SKILL.claimDamageCard] },
  { id: CHARACTER.schemer, maxHp: 3, skills: [SKILL.claimSourceCard] },
  { id: CHARACTER.prodigy, maxHp: 3, skills: [SKILL.drawTwoDistribute] },
  { id: CHARACTER.deflector, maxHp: 3, skills: [SKILL.damageRedirect, SKILL.damageRedirectDraw] },
];

export function characterHasSkill(characterId: string, skillId: string): boolean {
  return characters.find((ch) => ch.id === characterId)?.skills.includes(skillId) ?? false;
}

export function queryHasSkill(q: RulesQuery, player: PlayerId, skillId: string): boolean {
  return characterHasSkill(q.characterOf(player), skillId);
}

export function ctxHasSkill(ctx: EffectContext, player: PlayerId, skillId: string): boolean {
  return characterHasSkill(ctx.characterOf(player), skillId);
}
