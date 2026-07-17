import { describe, expect, it } from "vitest";
import {
  buildRegistry,
  type CardDef,
  type CharacterDef,
  type ContentModule,
} from "../src/content.js";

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
            kind: "basic",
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
      kind: "basic" as const,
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
          characters: [
            { id: "fx-c", maxHp: 3, skills: ["missing-skill"], faction: "test-faction" },
          ],
        }),
      ]),
    ).toThrow(/unknown skill/i);
  });

  it("rejects characters listing a skill twice", () => {
    const skill = {
      id: "fx-s",
      triggers: [
        {
          at: "on-death" as const,
          forced: true,
          when: () => true,
          effect: () => {},
        },
      ],
    };
    expect(() =>
      buildRegistry([
        mod({
          skills: [skill],
          characters: [
            { id: "fx-c", maxHp: 3, skills: ["fx-s", "fx-s"], faction: "test-faction" },
          ],
        }),
      ]),
    ).toThrow(/twice/i);
  });

  it("rejects a character with an empty faction", () => {
    expect(() =>
      buildRegistry([
        mod({
          characters: [{ id: "fx-c", maxHp: 3, skills: [], faction: "" }],
        }),
      ]),
    ).toThrow(/faction/i);
  });

  it("rejects a character with a missing faction (untyped content)", () => {
    // simulates content authored without TS's help, e.g. from JS or JSON
    const untyped = { id: "fx-c", maxHp: 3, skills: [] } as unknown as CharacterDef;
    expect(() =>
      buildRegistry([mod({ characters: [untyped] })]),
    ).toThrow(/faction/i);
  });

  it("accepts valid skill references and unknown-id getters throw", () => {
    const skill = {
      id: "fx-s",
      triggers: [
        {
          at: "on-death" as const,
          forced: true,
          when: () => true,
          effect: () => {},
        },
      ],
    };
    const r = buildRegistry([
      mod({
        skills: [skill],
        characters: [{ id: "fx-c", maxHp: 3, skills: ["fx-s"], faction: "test-faction" }],
      }),
    ]);
    expect(r.character("fx-c").skills).toEqual(["fx-s"]);
    expect(() => r.card("nope")).toThrow(/unknown card/i);
  });

  it("accepts a passive skill with no at/forced/when/effect", () => {
    const r = buildRegistry([
      mod({
        skills: [{ id: "x-marker" }],
        characters: [{ id: "fx-c", maxHp: 3, skills: ["x-marker"], faction: "test-faction" }],
      }),
    ]);
    expect(r.skill("x-marker").id).toBe("x-marker");
  });

  it("rejects a card granting an unknown skill", () => {
    expect(() =>
      buildRegistry([
        mod({
          cards: [
            {
              id: "fx-e",
              kind: "equipment",
              slot: "armor",
              copies: [],
              targets: { count: 0 },
              resolve: () => {},
              grantsSkill: "missing-skill",
            },
          ],
        }),
      ]),
    ).toThrow(/grants unknown skill/i);
  });

  it("rejects grantsSkill on a non-equipment card", () => {
    expect(() =>
      buildRegistry([
        mod({
          skills: [{ id: "x-marker" }],
          cards: [
            {
              id: "fx-a",
              kind: "basic",
              copies: [],
              targets: { count: 0 },
              resolve: () => {},
              grantsSkill: "x-marker",
            },
          ],
        }),
      ]),
    ).toThrow(/non-equipment card fx-a grants a skill/i);
  });

  it("rejects a card with an empty kind (untyped content)", () => {
    // kind is a closed union, so even an "empty" value needs an untyped
    // cast to construct — mirrors the missing-kind case below
    const untyped = {
      id: "fx-a",
      kind: "",
      copies: [],
      targets: { count: 0 },
      resolve: () => {},
    } as unknown as CardDef;
    expect(() => buildRegistry([mod({ cards: [untyped] })])).toThrow(/kind/i);
  });

  it("rejects a card with a missing kind (untyped content)", () => {
    // simulates content authored without TS's help, e.g. from JS or JSON
    const untyped = {
      id: "fx-a",
      copies: [],
      targets: { count: 0 },
      resolve: () => {},
    } as unknown as CardDef;
    expect(() => buildRegistry([mod({ cards: [untyped] })])).toThrow(/kind/i);
  });

  it("records module versions in load order", () => {
    const r = buildRegistry([mod({}), { ...mod({}), id: "m2", version: "0.1.0" }]);
    expect(r.moduleVersions).toEqual([
      { id: "m1", version: "0.0.1" },
      { id: "m2", version: "0.1.0" },
    ]);
  });

  it("content-facing card types are readonly (compile-time pins)", () => {
    const r = buildRegistry([
      mod({
        cards: [
          {
            id: "fx-a",
            kind: "basic",
            copies: [{ suit: "spade", rank: 7 }],
            targets: { count: 0 },
            resolve: () => {},
          },
        ],
      }),
    ]);
    const def = r.card("fx-a");
    // @ts-expect-error copies is a readonly array of readonly copies
    def.copies.push({ suit: "spade", rank: 1 });
    // @ts-expect-error copy elements are readonly
    def.copies[0]!.rank = 2;
    expect(def.copies.length).toBeGreaterThan(0);
  });
});
