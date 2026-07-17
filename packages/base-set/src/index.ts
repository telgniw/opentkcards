import type { ContentModule } from "@opencards/engine";
import { basics } from "./basics.js";
import { tricks } from "./tricks.js";
import { equipment, blackGuardSkill } from "./equipment.js";
import { characters } from "./characters.js";
import { skills } from "./skills.js";
import { makeHiddenRolesMode } from "./mode.js";

export * from "./ids.js";
export { makeHiddenRolesMode, DEFAULT_ROLE_TABLE } from "./mode.js";

export const baseSet: ContentModule = {
  id: "base-set",
  // bump whenever replay-relevant behavior changes (a shifted sim
  // determinism golden is the tell) — the replay version gate compares
  // this against stored artifacts
  version: "0.0.7",
  cards: [...basics, ...tricks, ...equipment],
  skills: [blackGuardSkill, ...skills],
  characters,
  modes: [makeHiddenRolesMode()],
};
