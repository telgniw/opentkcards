export const CARD = {
  attack: "attack",
  dodge: "dodge",
  heal: "heal",
  trickNegate: "trick-negate",
  drawTwo: "draw-two",
  forcedDiscard: "forced-discard",
  cardTheft: "card-theft",
  duel: "duel",
  massAttackMelee: "mass-attack-melee",
  massAttackRanged: "mass-attack-ranged",
  weaponRange2: "weapon-range-2",
  armorBlackGuard: "armor-black-guard",
  mountPlusOne: "mount-plus-one",
  mountMinusOne: "mount-minus-one",
} as const;

export const SKILL = {
  unlimitedAttack: "unlimited-attack",
  healOnDamageDealt: "heal-on-damage-dealt",
  drawOnTrick: "draw-on-trick",
  unlimitedTrickRange: "unlimited-trick-range",
  doubleResponse: "double-response",
  damageRedirect: "damage-redirect",
  skipDiscard: "skip-discard",
  claimDamageCard: "claim-damage-card",
  claimSourceCard: "claim-source-card",
  drawTwoDistribute: "draw-two-distribute",
  distanceMinusOne: "distance-minus-one",
  blackGuard: "black-guard",
  spadesAsHearts: "spades-as-hearts",
  replaceJudgment: "replace-judgment",
  claimJudgment: "claim-judgment",
  judgmentNoDodge: "judgment-no-dodge",
  judgedRetaliation: "judged-retaliation",
  drawRaid: "draw-raid",
  drawPlusOne: "draw-plus-one",
  lordGuard: "lord-guard",
  rescueBoost: "rescue-boost",
  attackDivert: "attack-divert",
  attackToll: "attack-toll",
} as const;

export const CHARACTER = {
  berserker: "berserker",
  reaver: "reaver",
  artificer: "artificer",
  warlord: "warlord",
  deflector: "deflector",
  abstainer: "abstainer",
  usurper: "usurper",
  schemer: "schemer",
  prodigy: "prodigy",
  horseman: "horseman",
  avenger: "avenger",
  raider: "raider",
  admiral: "admiral",
  sovereign: "sovereign",
  diverter: "diverter",
  idler: "idler",
} as const;

export const ROLE = {
  leader: "leader",
  guardian: "guardian",
  rebel: "rebel",
  traitor: "traitor",
} as const;

export const MODE = {
  hiddenRoles: "hidden-roles",
} as const;

// Every card def whose type is "trick" (tricks.ts). Content code (e.g.
// draw-on-trick) needs to identify tricks by id without importing tricks.ts,
// which would create a cycle (tricks.ts already imports SKILL for its own
// range/response checks).
export const TRICK_IDS: ReadonlySet<string> = new Set([
  CARD.trickNegate,
  CARD.drawTwo,
  CARD.forcedDiscard,
  CARD.cardTheft,
  CARD.duel,
  CARD.massAttackMelee,
  CARD.massAttackRanged,
]);

// Every card def whose kind is "basic" (basics.ts). Content code (the
// idler's attack-toll, Task 14) needs to identify basics by id without
// importing basics.ts, for the same import-cycle reason TRICK_IDS above
// exists (skills.ts already imports from ids.ts; basics.ts imports CARD from
// here too, so ids.ts importing basics.ts back would cycle).
export const BASIC_IDS: ReadonlySet<string> = new Set([CARD.attack, CARD.dodge, CARD.heal]);
