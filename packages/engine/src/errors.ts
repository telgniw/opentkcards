export type CommandErrorCode =
  | "game-crashed"
  | "game-finished"
  | "not-awaiting-you"
  | "unknown-question"
  | "unknown-option";

export interface CommandError {
  code: CommandErrorCode;
  message: string;
}
