import type { CharacterDef, EffectContext, PlayerId, RulesQuery } from "@opencards/engine";
import { CHARACTER, SKILL } from "./ids.js";

// Roster complete: 10 characters (base-set milestone Task 17).
export const characters: CharacterDef[] = [
  { id: CHARACTER.usurper, maxHp: 4, skills: [SKILL.claimDamageCard] },
  { id: CHARACTER.schemer, maxHp: 3, skills: [SKILL.claimSourceCard] },
  { id: CHARACTER.prodigy, maxHp: 3, skills: [SKILL.drawTwoDistribute] },
  { id: CHARACTER.deflector, maxHp: 3, skills: [SKILL.damageRedirect, SKILL.damageRedirectDraw] },
  { id: CHARACTER.berserker, maxHp: 4, skills: [SKILL.unlimitedAttack] },
  { id: CHARACTER.reaver, maxHp: 4, skills: [SKILL.healOnDamageDealt] },
  { id: CHARACTER.artificer, maxHp: 3, skills: [SKILL.drawOnTrick, SKILL.unlimitedTrickRange] },
  { id: CHARACTER.warlord, maxHp: 4, skills: [SKILL.doubleResponse] },
  { id: CHARACTER.abstainer, maxHp: 4, skills: [SKILL.skipDiscard] },
  { id: CHARACTER.horseman, maxHp: 4, skills: [SKILL.distanceMinusOne] },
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
