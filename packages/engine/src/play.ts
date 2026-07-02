import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { ChosenAction } from "./questions.js";
import type { PlayerId } from "./events.js";
import { enumeratePlayOptions } from "./enumerate.js";

export class PlayLoopFrame extends Frame {
  constructor(private player: PlayerId) {
    super();
  }
  proceed(g: Game, answer?: ChosenAction): void {
    if (answer) {
      if (answer.type === "pass") {
        g._pop(this);
        return;
      }
      if (answer.type === "play-card") {
        throw new Error("not implemented until task 7");
      }
      throw new Error("unexpected answer type in play loop");
    }
    g._ask(this, {
      id: g._nextQuestionId(),
      to: this.player,
      kind: "play-phase-action",
      prompt: "q.play-or-pass",
      options: enumeratePlayOptions(g, this.player),
    });
  }
}
