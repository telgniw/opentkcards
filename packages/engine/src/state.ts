import type { CardInstance, GameEvent, PlayerId, ZoneRef } from "./events.js";
import type { RngState } from "./rng.js";

// The per-player character snapshot state carries — a stripped-down copy of
// whatever CharacterDef (content.ts) fields are actually mechanics-relevant
// mid-game (skills live only on the content-side def, looked up by id via
// the registry). One alias shared by every site that stores or hands out
// this exact shape: PlayerState.character below, InitialStateConfig's
// per-player character field, and view.ts's SeatView.character.
export interface CharacterInfo {
  id: string;
  maxHp: number;
  faction: string;
}

export interface PlayerState {
  id: PlayerId;
  seat: number;
  character: CharacterInfo;
  hp: number;
  maxHp: number;
  alive: boolean;
  role: { id: string; revealed: boolean } | null;
  hand: CardInstance[];
  equipment: CardInstance[];
  delayed: CardInstance[];
}

export interface TurnState {
  active: PlayerId;
  phase: string;
  // play-phase card usage, reset each turn; keys are card def ids.
  // uses: proactive plays (card-played); plays: uses plus reactive response
  // plays (cards-moved reason "response") by the active player.
  playPhaseUses: Record<string, number>;
  playPhasePlays: Record<string, number>;
}

export interface GameState {
  players: PlayerState[];
  draw: CardInstance[];
  discard: CardInstance[];
  resolution: CardInstance[];
  // attribution for cards in the resolution zone, derived from card-played
  // events; keyed by instanceId, dropped when the card leaves the zone
  resolutionMeta: Record<number, { playedBy: PlayerId; targets: PlayerId[] }>;
  turn: TurnState | null;
  rng: RngState;
  finished: boolean;
  winners: PlayerId[];
}

export interface InitialStateConfig {
  players: { id: PlayerId; character: CharacterInfo }[];
  draw: CardInstance[];
  rng: RngState;
}

export function initialState(cfg: InitialStateConfig): GameState {
  if (new Set(cfg.players.map((p) => p.id)).size !== cfg.players.length)
    throw new Error("duplicate player id");
  // cfg.rng is aliased, not copied: the engine's single mutable rng source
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
    resolutionMeta: {},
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
      // pre-validate (incl. duplicates) so a bad event leaves state untouched
      if (new Set(e.cards).size !== e.cards.length)
        throw new Error("cards-moved lists a card twice");
      for (const id of e.cards)
        if (!from.some((c) => c.instanceId === id))
          throw new Error(`card ${id} not in source zone`);
      // reactive response plays (a card played to answer another card, via
      // a response window) count toward the active player's play-phase
      // plays, unlike proactive uses
      if (
        e.reason === "response" &&
        s.turn &&
        s.turn.phase === "play" &&
        e.from.zone === "hand" &&
        e.from.owner === s.turn.active
      ) {
        for (const id of e.cards) {
          const inst = from.find((c) => c.instanceId === id)!;
          s.turn.playPhasePlays[inst.defId] =
            (s.turn.playPhasePlays[inst.defId] ?? 0) + 1;
        }
      }
      for (const id of e.cards) {
        const i = from.findIndex((c) => c.instanceId === id);
        to.push(from.splice(i, 1)[0]!);
      }
      if (e.from.zone === "resolution")
        for (const id of e.cards) delete s.resolutionMeta[id];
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
      s.turn = {
        active: e.player,
        phase: "",
        playPhaseUses: {},
        playPhasePlays: {},
      };
      break;
    case "phase-started":
      // preserve counters across phases within the same player's turn;
      // only a genuinely new turn (or an unset turn) starts fresh
      if (s.turn && s.turn.active === e.player) {
        s.turn.phase = e.phase;
      } else {
        // defensive: unreachable in normal flow (every phase-started is
        // preceded by the same player's turn-started)
        s.turn = {
          active: e.player,
          phase: e.phase,
          playPhaseUses: {},
          playPhasePlays: {},
        };
      }
      break;
    case "game-ended":
      s.finished = true;
      s.winners = e.winners;
      break;
    case "card-played":
      // attribution for the resolution zone: the card moved into resolution
      // one event earlier (cards-moved reason "play")
      s.resolutionMeta[e.card] = { playedBy: e.player, targets: [...e.targets] };
      // proactive plays only count toward the active player's own turn
      if (s.turn && s.turn.phase === "play" && e.player === s.turn.active) {
        s.turn.playPhaseUses[e.defId] = (s.turn.playPhaseUses[e.defId] ?? 0) + 1;
        s.turn.playPhasePlays[e.defId] =
          (s.turn.playPhasePlays[e.defId] ?? 0) + 1;
      }
      break;
    case "play-retargeted": {
      const meta = s.resolutionMeta[e.card];
      if (!meta)
        throw new Error(`play-retargeted: card ${e.card} has no resolution attribution`);
      const i = meta.targets.indexOf(e.from);
      if (i < 0)
        throw new Error(`play-retargeted: ${e.from} is not a current target of card ${e.card}`);
      meta.targets[i] = e.to;
      break;
    }
    case "game-started":
    case "phase-ended":
    case "deck-reshuffled":
    case "question-asked":
    case "answered":
    case "damage-applied":
      break; // informational: no state delta
    default: {
      // new event variants must be classified here or fail to compile
      const _exhaustive: never = e;
      throw new Error(`unhandled event ${(_exhaustive as GameEvent).t}`);
    }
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
  const resIds = new Set(s.resolution.map((c) => c.instanceId));
  for (const key of Object.keys(s.resolutionMeta))
    if (!resIds.has(Number(key)))
      throw new Error(
        `invariant violated: resolutionMeta entry ${key} has no card in the resolution zone`,
      );
}
