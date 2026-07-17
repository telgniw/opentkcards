import { describe, expect, it } from "vitest";
import { characters } from "../src/characters.js";
import { CHARACTER } from "../src/ids.js";

const FACTIONS = new Set(["north", "west", "east", "neutral"]);

describe("character factions (public data)", () => {
  it("every character's faction is one of the content-defined factions", () => {
    for (const c of characters) expect(FACTIONS.has(c.faction)).toBe(true);
  });

  // Exact pin: extend this table as new characters land in later tasks.
  it("pins each character's faction", () => {
    const factionById = Object.fromEntries(characters.map((c) => [c.id, c.faction]));
    expect(factionById).toEqual({
      [CHARACTER.usurper]: "north",
      [CHARACTER.schemer]: "north",
      [CHARACTER.prodigy]: "north",
      [CHARACTER.berserker]: "west",
      [CHARACTER.reaver]: "west",
      [CHARACTER.artificer]: "west",
      [CHARACTER.horseman]: "west",
      [CHARACTER.deflector]: "east",
      [CHARACTER.abstainer]: "east",
      [CHARACTER.warlord]: "neutral",
      [CHARACTER.avenger]: "north",
      [CHARACTER.raider]: "north",
      [CHARACTER.admiral]: "east",
      [CHARACTER.sovereign]: "east",
      [CHARACTER.diverter]: "east",
      [CHARACTER.idler]: "west",
    });
  });

  // Task 13 (diverter): east grows to 5 — deflector, abstainer, admiral,
  // sovereign, diverter. A direct count pin, independent of the exact faction
  // table above, so a future faction re-shuffle cannot silently drift it.
  it("east faction has grown to 5 members with the diverter", () => {
    expect(characters.filter((c) => c.faction === "east")).toHaveLength(5);
  });

  // Task 14 (idler): west grows to 5 — berserker, reaver, artificer,
  // horseman, idler. Same independent-count-pin rationale as the east pin
  // above. This is also the LAST character of the C3 roster (16 total; see
  // basics.test.ts's roster count pin).
  it("west faction has grown to 5 members with the idler", () => {
    expect(characters.filter((c) => c.faction === "west")).toHaveLength(5);
  });
});
