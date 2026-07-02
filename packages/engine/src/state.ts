import type { CardInstance, GameEvent, PlayerId, ZoneRef } from "./events.js";
import type { RngState } from "./rng.js";

export interface PlayerState {
  id: PlayerId;
  seat: number;
  character: { id: string; maxHp: number };
  hp: number;
  maxHp: number;
  alive: boolean;
  role: { id: string; revealed: boolean } | null;
  hand: CardInstance[];
  equipment: CardInstance[];
  delayed: CardInstance[];
}

export interface GameState {
  players: PlayerState[];
  draw: CardInstance[];
  discard: CardInstance[];
  resolution: CardInstance[];
  turn: { active: PlayerId; phase: string } | null;
  rng: RngState;
  finished: boolean;
  winners: PlayerId[];
}

export interface InitialStateConfig {
  players: { id: PlayerId; character: { id: string; maxHp: number } }[];
  draw: CardInstance[];
  rng: RngState;
}

export function initialState(cfg: InitialStateConfig): GameState {
  return {
    players: cfg.players.map((p, i) => ({
      id: p.id,
      seat: i,
      character: p.character,
      hp: p.character.maxHp,
      maxHp: p.character.maxHp,
      alive: true,
      role: null,
      hand: [],
      equipment: [],
      delayed: [],
    })),
    draw: [...cfg.draw],
    discard: [],
    resolution: [],
    turn: null,
    rng: cfg.rng,
    finished: false,
    winners: [],
  };
}

export function player(s: GameState, id: PlayerId): PlayerState {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new Error(`unknown player ${id}`);
  return p;
}

function zoneArray(s: GameState, ref: ZoneRef): CardInstance[] {
  switch (ref.zone) {
    case "draw":
      return s.draw;
    case "discard":
      return s.discard;
    case "resolution":
      return s.resolution;
    case "hand":
      return player(s, ref.owner).hand;
    case "equipment":
      return player(s, ref.owner).equipment;
    case "delayed":
      return player(s, ref.owner).delayed;
  }
}

export function applyEvent(s: GameState, e: GameEvent): void {
  switch (e.t) {
    case "cards-moved": {
      const from = zoneArray(s, e.from);
      const to = zoneArray(s, e.to);
      for (const id of e.cards) {
        const i = from.findIndex((c) => c.instanceId === id);
        if (i < 0) throw new Error(`card ${id} not in source zone`);
        to.push(from.splice(i, 1)[0]!);
      }
      break;
    }
    case "hp-changed": {
      const p = player(s, e.player);
      p.hp = Math.max(0, Math.min(p.maxHp, p.hp + e.delta));
      if (p.hp !== e.hp) throw new Error("hp-changed event inconsistent");
      break;
    }
    case "player-died": {
      const p = player(s, e.player);
      p.alive = false;
      if (p.role) p.role = { ...p.role, revealed: true };
      break;
    }
    case "turn-started":
      s.turn = { active: e.player, phase: "" };
      break;
    case "phase-started":
      s.turn = { active: e.player, phase: e.phase };
      break;
    case "game-ended":
      s.finished = true;
      s.winners = e.winners;
      break;
    default:
      break; // informational events do not mutate state
  }
}

export function allCardIds(s: GameState): number[] {
  const zones = [
    s.draw,
    s.discard,
    s.resolution,
    ...s.players.flatMap((p) => [p.hand, p.equipment, p.delayed]),
  ];
  return zones.flat().map((c) => c.instanceId);
}

export function checkInvariants(s: GameState, expected?: Set<number>): void {
  const ids = allCardIds(s);
  const seen = new Set<number>();
  for (const id of ids) {
    if (seen.has(id))
      throw new Error(`invariant: card conservation violated, duplicate ${id}`);
    seen.add(id);
  }
  if (expected) {
    for (const id of expected)
      if (!seen.has(id))
        throw new Error(`invariant: card conservation violated, missing ${id}`);
    if (seen.size !== expected.size)
      throw new Error("invariant: card conservation violated, extra cards");
  }
  for (const p of s.players) {
    if (p.hp < 0 || p.hp > p.maxHp)
      throw new Error(`invariant: hp out of bounds for ${p.id}`);
  }
}
