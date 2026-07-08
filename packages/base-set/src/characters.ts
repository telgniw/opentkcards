import type { CharacterDef, EffectContext, PlayerId, RulesQuery } from "@opencards/engine";

// Roster fills in across later tasks; helpers are used by cards from now on.
export const characters: CharacterDef[] = [];

export function characterHasSkill(characterId: string, skillId: string): boolean {
  return characters.find((ch) => ch.id === characterId)?.skills.includes(skillId) ?? false;
}

export function queryHasSkill(q: RulesQuery, player: PlayerId, skillId: string): boolean {
  return characterHasSkill(q.characterOf(player), skillId);
}

export function ctxHasSkill(ctx: EffectContext, player: PlayerId, skillId: string): boolean {
  return characterHasSkill(ctx.characterOf(player), skillId);
}
