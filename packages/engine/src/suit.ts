import type { CardInstance, PlayerId, Suit } from "./events.js";
import type { GameState } from "./state.js";
import type { Registry } from "./content.js";
import { modifiersOf } from "./distance.js";

// Suit as read through the owner's active StatModifiers.suitOverride: a card
// whose suit equals `from` reads as `to` instead; the card's own suit passes
// through unchanged otherwise. First matching override wins — content is
// expected to declare at most one suit-override modifier per owner, so
// stacking/precedence among several is not a modeled concern.
//
// `owner` is deliberately a parameter rather than always the card's holder:
// content reads a hand card's suit with its holder as owner (the common
// case), but a judgment card's suit must be read with the JUDGING player as
// owner even though the card sits in the shared resolution zone and has no
// "holder" of its own — see JudgmentPayload (ctx.ts) for that contract.
export function effectiveSuit(
  s: GameState,
  r: Registry,
  owner: PlayerId,
  card: Readonly<CardInstance>,
): Suit {
  for (const m of modifiersOf(s, r, owner)) {
    if (m.suitOverride && m.suitOverride.from === card.suit) return m.suitOverride.to;
  }
  return card.suit;
}
