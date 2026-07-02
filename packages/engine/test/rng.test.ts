import { describe, expect, it } from "vitest";
import { nextU32, rngInt, seedRng, shuffle } from "../src/rng.js";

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
    expect(arr).not.toEqual([1, 2, 3, 4, 5, 6, 7, 8]); // guards no-op shuffle
  });

  it("golden values pin the sequence across code versions", () => {
    // If this breaks, the change breaks every stored replay artifact.
    const s = seedRng(42);
    const got = Array.from({ length: 6 }, () => nextU32(s));
    expect(got).toEqual([
      3825871779, 1851418855, 1383259262, 890322987, 2796912455, 4258306155,
    ]);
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
