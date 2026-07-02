import type { PlayerId } from "./events.js";

export type ChosenAction =
  | { type: "pass" }
  | { type: "play-card"; card: number; targets: PlayerId[] }
  | { type: "respond-card"; card: number }
  | { type: "choose"; value: string };

export interface QuestionOption {
  id: string;
  label: string; // i18n key
  action: ChosenAction;
}

export interface Question {
  id: string;
  to: PlayerId;
  kind: string; // e.g. "play-phase-action", "response-window", "choose"
  prompt: string; // i18n key
  options: QuestionOption[]; // never empty; includes pass/decline when legal
}

export interface Command {
  player: PlayerId;
  questionId: string;
  optionId: string;
}
