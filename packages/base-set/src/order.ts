import { rotateClockwise } from "@opencards/engine";
import type { PlayerId } from "@opencards/engine";

// Re-export the engine's rotateClockwise as fromAnchor for backward
// compatibility with existing base-set call sites.
export function fromAnchor(
  players: PlayerId[],
  anchor: PlayerId,
  dropAnchor = false,
): PlayerId[] {
  return rotateClockwise(players, anchor, dropAnchor);
}
