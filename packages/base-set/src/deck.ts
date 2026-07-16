import type { Suit } from "@opencards/engine";
import { CARD } from "./ids.js";

// Immutable at runtime: every array (and the COPIES record) is frozen, and
// elements are Readonly. The engine's CardDef.copies is itself a readonly
// array of Readonly copies, so no cast is needed here.
type Copy = Readonly<{ suit: Suit; rank: number }>;
const c = (suit: Suit, ...ranks: number[]): Copy[] =>
  ranks.map((rank) => ({ suit, rank }));
const f = (copies: Copy[]): readonly Copy[] => Object.freeze(copies);

// One standard poker deck, distributed per the approved design spec. Tests
// assert the bijection (52 unique suit/rank pairs) — edit only with the spec.
export const COPIES: Readonly<Record<string, readonly Copy[]>> = Object.freeze({
  [CARD.attack]: f([
    ...c("spade", 3, 4, 5, 8, 9),
    ...c("club", 3, 4, 8, 9, 10),
    ...c("heart", 4, 10, 11),
    ...c("diamond", 6, 8, 9),
  ]),
  [CARD.dodge]: f([...c("heart", 2, 8, 13), ...c("diamond", 2, 3, 4, 5, 7, 10, 11)]),
  [CARD.heal]: f([...c("heart", 3, 6, 7, 9, 12), ...c("diamond", 12)]),
  [CARD.trickNegate]: f([...c("spade", 11), ...c("club", 11), ...c("diamond", 13)]),
  [CARD.drawTwo]: f([...c("club", 7, 13), ...c("heart", 5)]),
  [CARD.forcedDiscard]: f([...c("spade", 2, 12), ...c("club", 6)]),
  [CARD.cardTheft]: f([...c("spade", 10, 13), ...c("club", 12)]),
  [CARD.duel]: f([...c("spade", 1), ...c("club", 1)]),
  [CARD.massAttackMelee]: f(c("spade", 7)),
  [CARD.massAttackRanged]: f(c("heart", 1)),
  [CARD.weaponRange2]: f(c("spade", 6)),
  [CARD.armorBlackGuard]: f(c("club", 2)),
  [CARD.mountPlusOne]: f(c("club", 5)),
  [CARD.mountMinusOne]: f(c("diamond", 1)),
});
