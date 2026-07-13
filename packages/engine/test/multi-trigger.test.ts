import { describe, expect, it } from "vitest";
import { DamageFrame } from "../src/damage.js";
import { buildRegistry } from "../src/content.js";
import { bareGame } from "./helpers.js";

describe("multi-trigger SkillDef", () => {
  it("one skill id fires at two timing points of the same damage event", () => {
    // fx-sentinel (added to fixtures in step 3) carries fx-echo:
    //   before-damage-applied: reduce damage by 1 (forced)
    //   after-damage-applied: heal owner 1 (forced)
    const g = bareGame(["p1", "p2"], ["fx-vanilla", "fx-sentinel"]);
    g._push(new DamageFrame("p1", "p2", 2));
    g._pump();
    // 4 maxHp - (2-1) damage + 1 heal = 4. Only-before gives 3, only-after
    // gives 3, neither gives 2 — 4 is reachable solely when BOTH fired.
    expect(g.state.players[1]!.hp).toBe(4);
  });

  it("rejects a skill binding the same timing point twice", () => {
    const b = {
      at: "before-damage-applied" as const,
      forced: true,
      when: () => true,
      effect: () => {},
    };
    expect(() =>
      buildRegistry([
        { id: "m", version: "0", skills: [{ id: "dup", triggers: [b, b] }] },
      ]),
    ).toThrow(/binds before-damage-applied twice/);
  });
});
