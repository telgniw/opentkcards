import type { ContentModule } from "@opencards/engine";
import { basics } from "./basics.js";
import { tricks } from "./tricks.js";
import { equipment, blackGuardSkill } from "./equipment.js";
import { characters } from "./characters.js";
import { skills } from "./skills.js";

export * from "./ids.js";

export const baseSet: ContentModule = {
  id: "base-set",
  version: "0.0.1",
  cards: [...basics, ...tricks, ...equipment],
  skills: [blackGuardSkill, ...skills],
  characters,
  modes: [],
};
