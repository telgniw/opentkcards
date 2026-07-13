import { randomBytes, randomInt } from "node:crypto";

// no 0/O, 1/I/L: codes get read aloud and retyped
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function newRoomCode(): string {
  let code = "";
  for (let i = 0; i < 5; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export function newToken(): string {
  return randomBytes(24).toString("base64url");
}

// uint32 seed source for game rng and seat shuffles
export function randomSeed(): number {
  return randomBytes(4).readUInt32LE(0);
}
