import type { PlayerId } from "./events.js";

// Clockwise rotation of a player ring, anchored at a given player.
// Anchor leads the result; dropAnchor removes it. Replaces the four
// duplicate rotation implementations across engine and base-set.
export function rotateClockwise(
  items: PlayerId[],
  anchor: PlayerId,
  dropAnchor = false,
): PlayerId[] {
  const i = items.indexOf(anchor);
  if (i < 0) return dropAnchor ? items.filter((v) => v !== anchor) : [...items];
  const rot = [...items.slice(i), ...items.slice(0, i)];
  return dropAnchor ? rot.slice(1) : rot;
}
