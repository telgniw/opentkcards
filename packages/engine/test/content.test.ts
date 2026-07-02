import { describe, expect, it } from "vitest";
import { buildRegistry, type ContentModule } from "../src/content.js";

const mod = (over: Partial<ContentModule>): ContentModule => ({
  id: "m1",
  version: "0.0.1",
  ...over,
});

describe("content registry", () => {
  it("indexes cards, skills, characters, modes by id", () => {
    const r = buildRegistry([
      mod({
        cards: [
          {
            id: "fx-a",
            type: "basic",
            copies: [{ suit: "spade", rank: 7 }],
            targets: { count: 0 },
            resolve: () => {},
          },
        ],
        modes: [
          {
            id: "fx-mode",
            seats: { min: 2, max: 8 },
            phases: [],
            setup: () => {},
            onDeath: () => null,
          },
        ],
      }),
    ]);
    expect(r.card("fx-a").id).toBe("fx-a");
    expect(r.mode("fx-mode").id).toBe("fx-mode");
  });

  it("rejects duplicate ids across modules", () => {
    const c = {
      id: "fx-a",
      type: "basic" as const,
      copies: [],
      targets: { count: 0 as const },
      resolve: () => {},
    };
    expect(() =>
      buildRegistry([mod({ cards: [c] }), { ...mod({ cards: [c] }), id: "m2" }]),
    ).toThrow(/duplicate/i);
  });

  it("rejects characters referencing unknown skills", () => {
    expect(() =>
      buildRegistry([
        mod({
          characters: [{ id: "fx-c", maxHp: 3, skills: ["missing-skill"] }],
        }),
      ]),
    ).toThrow(/unknown skill/i);
  });
});
