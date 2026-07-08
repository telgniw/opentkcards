import { describe, expect, it } from "vitest";
import * as api from "../src/index.js";

describe("public api", () => {
  it("exports the engine surface", () => {
    expect(api.ENGINE_VERSION).toBe("0.0.2");
    expect(typeof api.Game.create).toBe("function");
    expect(typeof api.buildRegistry).toBe("function");
  });
});
