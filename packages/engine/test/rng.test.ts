import { describe, expect, it } from "vitest";
import { rngInt, seedRng, shuffle } from "../src/rng.js";

describe("rng", () => {
  it("same seed produces the same sequence", () => {
    const a = seedRng(42);
    const b = seedRng(42);
    const seqA = Array.from({ length: 20 }, () => rngInt(a, 1000));
    const seqB = Array.from({ length: 20 }, () => rngInt(b, 1000));
    expect(seqA).toEqual(seqB);
  });

  it("different seeds diverge", () => {
    const a = seedRng(1);
    const b = seedRng(2);
    const seqA = Array.from({ length: 20 }, () => rngInt(a, 1000));
    const seqB = Array.from({ length: 20 }, () => rngInt(b, 1000));
    expect(seqA).not.toEqual(seqB);
  });

  it("shuffle is deterministic and a permutation", () => {
    const s = seedRng(7);
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    shuffle(s, arr);
    expect([...arr].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const s2 = seedRng(7);
    const arr2 = [1, 2, 3, 4, 5, 6, 7, 8];
    shuffle(s2, arr2);
    expect(arr2).toEqual(arr);
  });

  it("rngInt stays in range", () => {
    const s = seedRng(9);
    for (let i = 0; i < 500; i++) {
      const v = rngInt(s, 3);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(3);
    }
  });
});
