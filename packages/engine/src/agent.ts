import type { PlayerView } from "./view.js";
import type { Question } from "./questions.js";

export interface AgentAnswer {
  questionId: string;
  optionId: string;
}

// The pluggable socket for anything that answers questions: human network
// clients, random test bots, and strategic AIs are indistinguishable to the
// engine. Agents receive ONLY the filtered PlayerView and the (cloned)
// Question — never raw state or the event log.
export interface Agent {
  decide(view: PlayerView, question: Question): Promise<AgentAnswer>;
}
