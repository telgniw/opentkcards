export type TimingPoint =
  | "before-card-played"
  | "after-card-played"
  | "when-targeted"
  | "before-damage-applied"
  | "after-damage-applied"
  | "on-phase-start"
  | "on-phase-end"
  | "on-death";

import type { Game } from "./game.js";
import type { TriggerContext } from "./ctx.js";

export type TriggerData = Partial<
  Pick<TriggerContext, "damage" | "playedCard" | "phase" | "dying">
>;

export function fireTriggers(
  g: Game,
  at: TimingPoint,
  data: TriggerData,
): void {
  // Task 10 implements collection, deterministic ordering, forced/optional.
}
