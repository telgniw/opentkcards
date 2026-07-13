import { RandomAgent, type Agent, type AgentAnswer, type PlayerView, type Question } from "@opencards/engine";

// Stands in for a disconnected human: do as little as possible. Prefer the
// pass action, then a literal decline ("no" on skill offers), then a legal
// random pick (some questions force a real choice, e.g. discard selection).
export class PassPreferringAgent implements Agent {
  private random: RandomAgent;

  constructor(seed: number) {
    this.random = new RandomAgent(seed);
  }

  decide(view: PlayerView, q: Question): Promise<AgentAnswer> {
    const idle =
      q.options.find((o) => o.action.type === "pass") ??
      q.options.find((o) => o.id === "no");
    if (idle) return Promise.resolve({ questionId: q.id, optionId: idle.id });
    return this.random.decide(view, q);
  }
}
