import type { CharacterDef, EffectContext, PlayerId, RulesQuery } from "@opencards/engine";
import { CHARACTER, SKILL } from "./ids.js";

// Roster complete: 10 characters (base-set milestone Task 17). C3 extends
// the roster starting with avenger (Task 9).
// Factions are PUBLIC character data (unlike roles, which stay hidden);
// the pin in test/characters.test.ts extends this table as new characters
// land.
export const characters: CharacterDef[] = [
  {
    id: CHARACTER.usurper,
    maxHp: 4,
    skills: [SKILL.claimDamageCard, SKILL.lordGuard],
    faction: "north",
  },
  {
    id: CHARACTER.schemer,
    maxHp: 3,
    skills: [SKILL.claimSourceCard, SKILL.replaceJudgment],
    faction: "north",
  },
  {
    id: CHARACTER.prodigy,
    maxHp: 3,
    skills: [SKILL.drawTwoDistribute, SKILL.claimJudgment],
    faction: "north",
  },
  {
    id: CHARACTER.deflector,
    maxHp: 3,
    skills: [SKILL.damageRedirect, SKILL.spadesAsHearts],
    faction: "east",
  },
  { id: CHARACTER.berserker, maxHp: 4, skills: [SKILL.unlimitedAttack], faction: "west" },
  { id: CHARACTER.reaver, maxHp: 4, skills: [SKILL.healOnDamageDealt], faction: "west" },
  {
    id: CHARACTER.artificer,
    maxHp: 3,
    skills: [SKILL.drawOnTrick, SKILL.unlimitedTrickRange],
    faction: "west",
  },
  { id: CHARACTER.warlord, maxHp: 4, skills: [SKILL.doubleResponse], faction: "neutral" },
  { id: CHARACTER.abstainer, maxHp: 4, skills: [SKILL.skipDiscard], faction: "east" },
  {
    id: CHARACTER.horseman,
    maxHp: 4,
    skills: [SKILL.distanceMinusOne, SKILL.judgmentNoDodge],
    faction: "west",
  },
  { id: CHARACTER.avenger, maxHp: 4, skills: [SKILL.judgedRetaliation], faction: "north" },
  { id: CHARACTER.raider, maxHp: 4, skills: [SKILL.drawRaid], faction: "north" },
  { id: CHARACTER.admiral, maxHp: 3, skills: [SKILL.drawPlusOne], faction: "east" },
  { id: CHARACTER.sovereign, maxHp: 4, skills: [SKILL.rescueBoost], faction: "east" },
  { id: CHARACTER.diverter, maxHp: 3, skills: [SKILL.attackDivert], faction: "east" },
  // LORD-capable: the idler also carries a lord skill in the classic
  // ruleset, deferred (only attack-toll ships this task — see skills.ts).
  { id: CHARACTER.idler, maxHp: 3, skills: [SKILL.attackToll], faction: "west" },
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
