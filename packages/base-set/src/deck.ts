import type { Suit } from "@opencards/engine";
import { CARD } from "./ids.js";

type Copy = { suit: Suit; rank: number };
const c = (suit: Suit, ...ranks: number[]): Copy[] =>
  ranks.map((rank) => ({ suit, rank }));

// One standard poker deck, distributed per the approved design spec. Tests
// assert the bijection (52 unique suit/rank pairs) — edit only with the spec.
export const COPIES: Record<string, Copy[]> = {
  [CARD.attack]: [
    ...c("spade", 3, 4, 5, 8, 9),
    ...c("club", 3, 4, 8, 9, 10),
    ...c("heart", 4, 10, 11),
    ...c("diamond", 6, 8, 9),
  ],
  [CARD.dodge]: [...c("heart", 2, 8, 13), ...c("diamond", 2, 3, 4, 5, 7, 10, 11)],
  [CARD.heal]: [...c("heart", 3, 6, 7, 9, 12), ...c("diamond", 12)],
  [CARD.trickNegate]: [...c("spade", 11), ...c("club", 11), ...c("diamond", 13)],
  [CARD.drawTwo]: [...c("club", 7, 13), ...c("heart", 5)],
  [CARD.forcedDiscard]: [...c("spade", 2, 12), ...c("club", 6)],
  [CARD.cardTheft]: [...c("spade", 10, 13), ...c("club", 12)],
  [CARD.duel]: [...c("spade", 1), ...c("club", 1)],
  [CARD.massAttackMelee]: c("spade", 7),
  [CARD.massAttackRanged]: c("heart", 1),
  [CARD.weaponRange2]: c("spade", 6),
  [CARD.armorBlackGuard]: c("club", 2),
  [CARD.mountPlusOne]: c("club", 5),
  [CARD.mountMinusOne]: c("diamond", 1),
};
