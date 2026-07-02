export interface RngState {
  a: number;
  b: number;
  c: number;
  d: number;
}

export function seedRng(seed: number): RngState {
  let h = seed >>> 0;
  const split = (): number => {
    h = (h + 0x9e3779b9) >>> 0;
    let z = h;
    z ^= z >>> 16;
    z = Math.imul(z, 0x21f0aaad);
    z ^= z >>> 15;
    z = Math.imul(z, 0x735a2d97);
    z ^= z >>> 15;
    return z >>> 0;
  };
  const s: RngState = { a: split(), b: split(), c: split(), d: split() };
  for (let i = 0; i < 12; i++) nextU32(s);
  return s;
}

export function nextU32(s: RngState): number {
  const t = (s.a + s.b) >>> 0;
  s.a = (s.b ^ (s.b >>> 9)) >>> 0;
  s.b = (s.c + (s.c << 3)) >>> 0;
  s.c = (((s.c << 21) | (s.c >>> 11)) + ((s.d = (s.d + 1) >>> 0), t)) >>> 0;
  return (t + s.d) >>> 0;
}

// Modulo bias is negligible for game-sized n and keeps the code simple.
export function rngInt(s: RngState, n: number): number {
  if (n <= 0) return 0;
  return nextU32(s) % n;
}

export function shuffle<T>(s: RngState, arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rngInt(s, i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}
