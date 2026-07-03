import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { PlayerId } from "./events.js";
import { player } from "./state.js";

export class DamageFrame extends Frame {
  readonly damage: { source: PlayerId | null; target: PlayerId; amount: number };
  constructor(source: PlayerId | null, target: PlayerId, amount: number) {
    super();
    this.damage = { source, target, amount };
  }
  proceed(g: Game): void {
    // Interim (Task 8): apply damage directly. Task 9 adds the full staged
    // pipeline with triggers, death handling, and win check.
    const t = player(g.state, this.damage.target);
    g._pop(this);
    if (!t.alive || this.damage.amount <= 0) return;
    g._emit({
      t: "damage-applied",
      source: this.damage.source,
      target: this.damage.target,
      amount: this.damage.amount,
    });
    g._emit({
      t: "hp-changed",
      player: t.id,
      delta: -this.damage.amount,
      hp: Math.max(0, t.hp - this.damage.amount),
    });
  }
}
