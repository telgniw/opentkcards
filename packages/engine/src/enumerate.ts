import type { Game } from "./game.js";
import type { PlayerId } from "./events.js";
import type { QuestionOption } from "./questions.js";

export function enumeratePlayOptions(
  g: Game,
  self: PlayerId,
): QuestionOption[] {
  const options: QuestionOption[] = [];
  options.push({ id: "pass", label: "opt.pass", action: { type: "pass" } });
  return options;
}
