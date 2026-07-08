import type { ContentModule } from "@opencards/engine";
import { basics } from "./basics.js";
import { tricks } from "./tricks.js";
import { characters } from "./characters.js";

export * from "./ids.js";

export const baseSet: ContentModule = {
  id: "base-set",
  version: "0.0.1",
  cards: [...basics, ...tricks],
  skills: [],
  characters,
  modes: [],
};
