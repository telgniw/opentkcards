import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { PlayerId } from "./events.js";
import type { ResponseWindowOptions } from "./ctx.js";

export class ResponseWindowFrame extends Frame {
  constructor(readonly opts: ResponseWindowOptions) {
    super();
  }
  proceed(_g: Game): void {
    throw new Error("not implemented until task 8");
  }
}

export class ChooseFrame extends Frame {
  constructor(
    readonly player_: PlayerId,
    readonly prompt: string,
    readonly choices: { id: string; label: string }[],
    readonly onChosen: (id: string) => void,
  ) {
    super();
  }
  proceed(_g: Game): void {
    throw new Error("not implemented until task 8");
  }
}
