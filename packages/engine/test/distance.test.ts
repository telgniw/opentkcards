import { describe, expect, it } from "vitest";
import { buildRegistry } from "../src/content.js";
import { initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import { effectiveDistance, attackRange } from "../src/distance.js";
import { fixtures } from "./fixtures.js";

function fourSeats() {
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
    players: [mk("a"), mk("b"), mk("c", "fx-skittish"), mk("d")],
    draw: [],
    rng: seedRng(1),
  });
  return { state, registry };
}

describe("modifier-aware distance", () => {
  it("sums equipment and skill modifiers, floors at 1", () => {
    const { state, registry } = fourSeats();
    expect(effectiveDistance(state, registry, "a", "b")).toBe(1);
    // fx-skittish carries fx-farsight (distanceToOthers -1): c->a base 2 -> 1
    expect(effectiveDistance(state, registry, "c", "a")).toBe(1);
    // defense mount on b (+1 as seen by others): a->b becomes 2
    state.players[1]!.equipment.push({ instanceId: 900, defId: "fx-mount-def", suit: "club", rank: 5 });
    expect(effectiveDistance(state, registry, "a", "b")).toBe(2);
    // offense mount on a (-1 toward others) cancels it
    state.players[0]!.equipment.push({ instanceId: 901, defId: "fx-mount-off", suit: "diamond", rank: 1 });
    expect(effectiveDistance(state, registry, "a", "b")).toBe(1);
    // floor at 1 even when modifiers push below (c is adjacent to d, with -1)
    expect(effectiveDistance(state, registry, "c", "d")).toBe(1);
  });

  it("attack range: base 1, weapon overrides by max", () => {
    const { state, registry } = fourSeats();
    expect(attackRange(state, registry, "a")).toBe(1);
    state.players[0]!.equipment.push({ instanceId: 902, defId: "fx-longarm", suit: "spade", rank: 6 });
    expect(attackRange(state, registry, "a")).toBe(2);
  });

  it("death cleanup drops equipment modifiers; skill modifiers persist", () => {
    const { state, registry } = fourSeats();
    // character-skill modifiers persist through death (deathrattle seam
    // still computes honest distances): dead c keeps farsight, base 2 -> 1
    state.players[2]!.alive = false;
    expect(effectiveDistance(state, registry, "c", "a")).toBe(1);
    // equipment stops at death cleanup automatically: the zone empties
    const b = state.players[1]!;
    b.equipment.push({ instanceId: 903, defId: "fx-mount-def", suit: "club", rank: 5 });
    expect(effectiveDistance(state, registry, "a", "b")).toBe(2);
    b.alive = false;
    state.discard.push(...b.equipment.splice(0));
    expect(effectiveDistance(state, registry, "a", "b")).toBe(1);
  });

  it("attack range takes the max contribution, not the sum", () => {
    const { state, registry } = fourSeats();
    state.players[0]!.equipment.push(
      { instanceId: 904, defId: "fx-longarm", suit: "spade", rank: 6 },
      { instanceId: 905, defId: "fx-longarm", suit: "spade", rank: 6 },
    );
    expect(attackRange(state, registry, "a")).toBe(2); // max(1, 2, 2), not 3
  });

  it("distance modifiers sum across pieces", () => {
    const { state, registry } = fourSeats();
    state.players[1]!.equipment.push(
      { instanceId: 906, defId: "fx-mount-def", suit: "club", rank: 5 },
      { instanceId: 907, defId: "fx-mount-def", suit: "club", rank: 5 },
    );
    expect(effectiveDistance(state, registry, "a", "b")).toBe(3); // 1 + 2
  });
});
