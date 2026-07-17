import { describe, expect, it } from "vitest";
import { buildRegistry } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { effectiveSuit } from "../src/suit.js";
import { fixtures } from "./fixtures.js";
import type { CardInstance } from "../src/events.js";

function twoSeats() {
  const registry = buildRegistry([fixtures]);
  const mk = (id: string, ch = "fx-vanilla") => ({
    id,
    character: {
      id: ch,
      maxHp: registry.character(ch).maxHp,
      faction: registry.character(ch).faction,
    },
  });
  const state = initialState({
    players: [mk("a", "fx-trickster"), mk("b")],
    draw: [],
    rng: seedRng(1),
  });
  return { state, registry };
}

const card = (suit: CardInstance["suit"], instanceId = 1): CardInstance => ({
  instanceId,
  defId: "fx-blank",
  suit,
  rank: 5,
});

describe("effectiveSuit", () => {
  it("returns heart for a spade card when the owner carries fx-suit-swap's override", () => {
    const { state, registry } = twoSeats();
    expect(effectiveSuit(state, registry, "a", card("spade"))).toBe("heart");
  });

  it("passes non-matching suits through unchanged even with the override present", () => {
    const { state, registry } = twoSeats();
    expect(effectiveSuit(state, registry, "a", card("heart"))).toBe("heart");
    expect(effectiveSuit(state, registry, "a", card("club"))).toBe("club");
    expect(effectiveSuit(state, registry, "a", card("diamond"))).toBe("diamond");
  });

  it("a player without the override sees the card's raw suit", () => {
    const { state, registry } = twoSeats();
    expect(effectiveSuit(state, registry, "b", card("spade"))).toBe("spade");
  });
});
