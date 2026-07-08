# @opencards/base-set

The first content package for `@opencards/engine`: a 52-card poker-bijection
deck, 10 characters, and a hidden-roles mode for 4 to 8 players. It is
ordinary TypeScript content built on the engine's public plugin API; the
engine core has no knowledge of any of it.

## Cards

Every card is a standard playing card (one suit/rank pair per copy); the
copies column is the count across the 52-card deck. The effect column
runs long by design (a table stays scannable; wrapped prose per card would
not), so line-length and pipe-alignment linting are scoped off for it.

<!-- markdownlint-disable MD013 MD060 -->

| id | type | copies | effect |
| ------------------- | --------- | -----: | ----------------------------------------------------------------------------------- |
| attack | basic | 16 | Deal 1 damage to a target in range unless they dodge; one proactive use per play phase unless a skill lifts the limit. |
| dodge | basic | 10 | Response-only; cancels one attack targeting the holder. |
| heal | basic | 6 | Restore 1 hp to self. Playable proactively only while wounded; also playable into a rescue window regardless of hp. |
| trick-negate | trick | 3 | Response-only; cancels the trick or response it is played against. Negation chains resolve last-played-first. |
| draw-two | trick | 3 | Draw 2 cards. Negatable. |
| forced-discard | trick | 3 | Target discards one card of the caster's choice (hand or an exact equipment card). Negatable. |
| card-theft | trick | 3 | Take one card from a target's hand or equipment into the caster's hand. Range 1 unless the caster has unlimited-trick-range. Negatable. |
| duel | trick | 2 | Caster and target alternate playing attack cards; whoever fails to contribute takes 1 damage. Negatable. |
| mass-attack-melee | trick | 1 | Every other player, in seat order, plays an attack card or takes 1 damage. Each player's portion is separately negatable. |
| mass-attack-ranged | trick | 1 | Every other player, in seat order, plays a dodge card or takes 1 damage. Each player's portion is separately negatable. |
| weapon-range-2 | equipment | 1 | Weapon slot. Sets attack range to 2. |
| armor-black-guard | equipment | 1 | Armor slot. Grants black-guard: voids an incoming spade or club attack before it resolves. |
| mount-plus-one | equipment | 1 | Mount-defense slot. Adds 1 to the distance other players compute toward the holder. |
| mount-minus-one | equipment | 1 | Mount-offense slot. Subtracts 1 from the distance the holder computes toward others. |

<!-- markdownlint-enable MD013 MD060 -->

## Characters

<!-- markdownlint-disable MD013 MD060 -->

| id | hp | skills |
| --- | --- | --- |
| usurper | 4 | claim-damage-card: after taking damage from a card still in resolution, may claim that card into hand instead of it discarding. |
| schemer | 3 | claim-source-card: after taking damage from a living player, may take one card (hand or an exact equipment card) from that player into hand. |
| prodigy | 3 | draw-two-distribute: after taking damage, may draw 2 and give each drawn card to any player (including self), once per point of damage. |
| deflector | 3 | damage-redirect: before taking damage, may discard a heart card to redirect the damage to another player. damage-redirect-draw: after redirected damage lands, the receiver draws cards equal to their hp deficit. |
| berserker | 4 | unlimited-attack: lifts the once-per-play-phase limit on playing attack cards. |
| reaver | 4 | heal-on-damage-dealt: after dealing damage to a target within distance 1, heal 1 if wounded. |
| artificer | 3 | draw-on-trick: before playing a trick card, may draw 1. unlimited-trick-range: lifts card-theft's range restriction. |
| warlord | 4 | double-response: other players must contribute 2 cards instead of 1 to answer this player's attack, and to continue a duel against this player. |
| abstainer | 4 | skip-discard: may skip the discard phase if no attack was used or played during the own play phase. |
| horseman | 4 | distance-minus-one: subtracts 1 from the distance the holder computes toward others. |

<!-- markdownlint-enable MD013 MD060 -->

The armor-black-guard equipment card also grants black-guard while worn; it
is not on any character sheet.

## Hidden-roles mode

`hidden-roles` seats 4 to 8 players. One seat is dealt leader (revealed, plus
1 max hp); the rest are dealt guardian, rebel, or traitor (hidden) from
`DEFAULT_ROLE_TABLE`, a role count per player count. Losing the leader pays
the rebel team, unless a lone traitor is the sole survivor; eliminating every
rebel and traitor pays the leader and guardian team.

House-ruled role counts (for example, more traitors at a larger table) pass
a custom `RoleTable` to `makeHiddenRolesMode`:

```ts
import { makeHiddenRolesMode } from "@opencards/base-set";

const mode = makeHiddenRolesMode({
  4: { leader: 1, guardian: 1, rebel: 1, traitor: 1 },
  // ...
});
```

## Loading the content

```ts
import { Game } from "@opencards/engine";
import { baseSet, CHARACTER } from "@opencards/base-set";

const game = Game.create({
  content: [baseSet],
  mode: "hidden-roles",
  players: [
    { id: "p1", character: CHARACTER.berserker },
    { id: "p2", character: CHARACTER.schemer },
    { id: "p3", character: CHARACTER.reaver },
    { id: "p4", character: CHARACTER.warlord },
  ],
  seed: 1,
});
```

## Determinism

Same seed, same command sequence, same game: this package makes no use of
wall-clock time or any randomness outside `state.rng`, so it inherits the
engine's replay guarantee.
