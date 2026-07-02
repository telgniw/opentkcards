import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { PlayerId } from "./events.js";

export class DamageFrame extends Frame {
  readonly damage: { source: PlayerId | null; target: PlayerId; amount: number };
  constructor(source: PlayerId | null, target: PlayerId, amount: number) {
    super();
    this.damage = { source, target, amount };
  }
  proceed(_g: Game): void {
    throw new Error("not implemented until task 9");
  }
}
