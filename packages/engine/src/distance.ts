import type { PlayerId } from "./events.js";
import type { GameState } from "./state.js";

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
