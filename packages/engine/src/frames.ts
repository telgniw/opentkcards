import type { Game } from "./game.js";
import type { ChosenAction } from "./questions.js";

export abstract class Frame {
  // Called by the pump when this frame is on top of the stack.
  // First call: answer undefined. After a question: answer is the chosen action.
  abstract proceed(g: Game, answer?: ChosenAction): void;
}

export const STACK_DEPTH_CAP = 64;
export const PUMP_ITERATION_CAP = 10_000;
