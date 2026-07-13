import type { Agent, AgentAnswer } from "./agent.js";
import type { PlayerView } from "./view.js";
import type { Question } from "./questions.js";

// Tiny standalone PRNG, deliberately not the engine's rng.ts (seedRng):
// an agent sits outside the determinism boundary, so agent randomness must
// never draw from the game-state RNG that seeds and shuffles the deck.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RandomAgent implements Agent {
  private next: () => number;
  constructor(seed: number) {
    this.next = mulberry32(seed);
  }
  decide(_view: PlayerView, q: Question): Promise<AgentAnswer> {
    const pick = q.options[Math.floor(this.next() * q.options.length)]!;
    return Promise.resolve({ questionId: q.id, optionId: pick.id });
  }
}
