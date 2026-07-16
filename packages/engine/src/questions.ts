import type { CardInstance, PlayerId } from "./events.js";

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

// Display-only context for a pending question: never validated by submit,
// never persisted in replay artifacts (config + commands only), never read
// back by the engine. Clients render it; that is its whole job.
//
// Contexts are frozen (shallow, plus a frozen `targets` array) at ask time;
// neither the engine nor content may mutate a context after it has been
// asked. Views hand out structuredClone copies of the pending question, so
// consumers holding a view are unaffected by the freeze and remain free to
// mutate their own copy.
export interface QuestionContext {
  card?: CardInstance;   // the card this question is about; may already be
                         // in the discard pile (negate chains)
  source?: PlayerId;     // who played it / whose demand this is
  targets?: PlayerId[];  // who it affects (current target, dying player, ...)
  needed?: number;       // remaining cards demanded (engine-computed)
  amount?: number;       // damage at stake, when known
  via?: PlayerId;        // the player whose redirect brought this damage to
                         // its current target — nothing broader (pinned)
}

export interface Question {
  id: string;
  to: PlayerId;
  kind: string; // e.g. "play-phase-action", "response-window", "choose"
  prompt: string; // i18n key
  options: QuestionOption[]; // never empty; includes pass/decline when legal
  context?: QuestionContext;
}

export interface Command {
  player: PlayerId;
  questionId: string;
  optionId: string;
}
