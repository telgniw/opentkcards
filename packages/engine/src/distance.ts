import type { PlayerId } from "./events.js";
import type { GameState } from "./state.js";
import type { Registry, StatModifiers } from "./content.js";
import { player } from "./state.js";

// Base seat-ring distance over alive players. Modifier hooks arrive with
// equipment content in Plan 2; the signature accepts a flat modifier already.
export function seatDistance(
  s: GameState,
  from: PlayerId,
  to: PlayerId,
  modifier = 0,
): number {
  if (from === to) return 0;
  const ring = s.players.filter((p) => p.alive || p.id === from || p.id === to);
  const i = ring.findIndex((p) => p.id === from);
  const j = ring.findIndex((p) => p.id === to);
  if (i < 0 || j < 0) throw new Error("distance: unknown player");
  const n = ring.length;
  const cw = (j - i + n) % n;
  const ccw = (i - j + n) % n;
  return Math.max(1, Math.min(cw, ccw) + modifier);
}

// Deliberate policy, no alive-check: modifiers live where the pieces live.
// Equipment modifiers stop at death cleanup automatically (the zone empties),
// while character-skill modifiers persist so the dying player's own
// deathrattle seam still computes honest distances.
// Exported: suit.ts's effectiveSuit collects the SAME set of modifiers
// (character skills + equipment) to apply StatModifiers.suitOverride, so it
// reuses this function rather than duplicating the collection logic.
export function modifiersOf(s: GameState, r: Registry, id: PlayerId): StatModifiers[] {
  const p = player(s, id);
  const out: StatModifiers[] = [];
  for (const skillId of r.character(p.character.id).skills) {
    const m = r.skill(skillId).modifiers;
    if (m) out.push(m);
  }
  for (const c of p.equipment) {
    const m = r.card(c.defId).modifiers;
    if (m) out.push(m);
  }
  return out;
}

// Modifier-aware seat distance: sums defense modifiers carried by the
// destination player (distanceFromOthers) and offense modifiers carried by
// the origin player (distanceToOthers), then floors at 1 via seatDistance.
export function effectiveDistance(
  s: GameState,
  r: Registry,
  from: PlayerId,
  to: PlayerId,
): number {
  if (from === to) return 0;
  const plus = modifiersOf(s, r, to).reduce((n, m) => n + (m.distanceFromOthers ?? 0), 0);
  const minus = modifiersOf(s, r, from).reduce((n, m) => n + (m.distanceToOthers ?? 0), 0);
  return seatDistance(s, from, to, plus + minus);
}

// Effective attack range: base 1, overridden by the max attackRange
// contribution among equipped weapons/skills (contributions do not stack).
export function attackRange(s: GameState, r: Registry, p: PlayerId): number {
  return Math.max(1, ...modifiersOf(s, r, p).map((m) => m.attackRange ?? 0));
}
