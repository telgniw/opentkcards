import type { Game } from "./game.js";
import type { ChosenAction } from "./questions.js";

export abstract class Frame {
  // Called by the pump when this frame is on top of the stack, and once
  // directly by submit() after an answer. The answer is delivered on exactly
  // ONE proceed call — the one right after submission; consume it then and
  // store whatever you need as frame state. Every other call (the initial
  // one, and each resume after a child frame pops) passes answer=undefined,
  // so frames are self-tracking state machines. Never mutate g.state
  // directly — all mutation goes through g._emit.
  abstract proceed(g: Game, answer?: ChosenAction): void;
}

export const STACK_DEPTH_CAP = 64;
export const PUMP_ITERATION_CAP = 10_000;
