import type { PlayerId } from "./events.js";

/**
 * Clockwise rotation of a player ring, anchored at a given player.
 * The anchor leads the result; dropAnchor removes it.
 *
 * @param players - Player IDs in seat order (the player ring).
 * @param anchor  - The player to rotate around.
 * @param dropAnchor - If true, omit the anchor from the result.
 * @returns Rotated array starting at anchor (or after anchor if dropAnchor).
 */
export function rotateClockwise(
  players: PlayerId[],
  anchor: PlayerId,
  dropAnchor = false,
): PlayerId[] {
  const i = players.indexOf(anchor);
  if (i < 0) return dropAnchor ? players.filter((v) => v !== anchor) : [...players];
  const rot = [...players.slice(i), ...players.slice(0, i)];
  return dropAnchor ? rot.slice(1) : rot;
}
