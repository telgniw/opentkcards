import { Game } from "../src/game.js";
import { buildRegistry } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { fixtures } from "./fixtures.js";

export function bareGame(players: string[], characters?: string[]): Game {
  const registry = buildRegistry([fixtures]);
  const state = initialState({
    players: players.map((id, i) => {
      const ch = registry.character(characters?.[i] ?? "fx-vanilla");
      return { id, character: { id: ch.id, maxHp: ch.maxHp } };
    }),
    draw: [],
    rng: seedRng(1),
  });
  for (const p of state.players)
    p.role =
      p.seat === 0
        ? { id: "fx-lord", revealed: true }
        : { id: "fx-agent", revealed: false };
  return Game.forTest(state, registry, "fx-mode");
}
