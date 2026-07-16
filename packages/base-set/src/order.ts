import type { PlayerId } from "@opencards/engine";

// Clockwise rotation of `players` anchored at `anchor`. Anchor leads the
// result; dropAnchor removes it. Used for both ask-order and display
// menus so the two never diverge again.
export function fromAnchor(
  players: PlayerId[],
  anchor: PlayerId,
  dropAnchor = false,
): PlayerId[] {
  const i = players.indexOf(anchor);
  if (i < 0) return dropAnchor ? players.filter((p) => p !== anchor) : [...players];
  const rot = [...players.slice(i), ...players.slice(0, i)];
  return dropAnchor ? rot.slice(1) : rot;
}
