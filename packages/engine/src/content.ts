import type { CardInstance, PlayerId, Suit } from "./events.js";
import type {
  DeathContext,
  EffectContext,
  PhaseContext,
  TriggerContext,
} from "./ctx.js";
import type { TimingPoint } from "./triggers.js";
import type { GameState } from "./state.js";
import type { RulesQuery } from "./query.js";

export interface TargetSpec {
  count: 0 | 1;
  // candidate is always another alive player; omit filter to allow all
  filter?: (q: RulesQuery, source: PlayerId, candidate: PlayerId) => boolean;
}

export interface StatModifiers {
  // added to the distance OTHERS compute toward the owner (defense mounts)
  distanceFromOthers?: number;
  // added to the distance the owner computes toward others (offense mounts,
  // distance-reduction skills); carries its own sign, e.g. -1
  distanceToOthers?: number;
  // absolute attack range contribution; effective range = max(1, contributions)
  attackRange?: number;
  // suit as read wherever content checks a card's suit for this owner: hand
  // cards; judgment cards when the owner is the JUDGING player (see
  // JudgmentPayload in ctx.ts); and PLAYED cards when the owner is the
  // player who PLAYED them (e.g. base-set's black-guard armor reads the
  // attacker's overrides, not the wearer's) — a card whose suit equals
  // `from` reads as `to` instead. See suit.ts's effectiveSuit for the
  // collection/apply logic.
  suitOverride?: { from: Suit; to: Suit };
  // Rescue contribution bonus (classic LORD-skill mechanic, verified): while
  // the OWNER of this modifier is DYING in a rescue window (damage.ts's
  // RescueFrame), a CONTRIBUTOR whose faction equals the owner's own faction
  // counts `bonus` extra toward the deficit instead of 1 — see damage.ts's
  // rescueValue for the read side (its sole consumer today). Faction values
  // stay opaque to the engine beyond non-emptiness (see CharacterDef.faction
  // below) — only their EQUALITY is read here, never a specific value.
  // `gateRole`, if set, additionally requires the owner's OWN roleOf to equal
  // this string at rescue time (also an opaque id — see StateReaders.roleOf
  // in readers.ts); omit for an unconditional (non-LORD) bonus. The owner's
  // own contribution never qualifies regardless of this field: rescueValue
  // special-cases dying === contributor before any modifier is consulted.
  // CAVEAT: gateRole keys OBSERVABLE behavior (whether a same-faction heal
  // counts 1 or bonus+1) on a role value — a contributor can infer the
  // result by watching whether their heal saved outright, so gating on a
  // HIDDEN role would leak it through rescue arithmetic; safe only for a
  // PUBLIC role (e.g. base-set's ROLE.leader, revealed at setup).
  rescueValueWithSameFaction?: { bonus: number; gateRole?: string };
}

export type EquipSlot = "weapon" | "armor" | "mount-defense" | "mount-offense";

export interface CardDef {
  id: string;
  // closed union, unlike CharacterDef.faction: this vocabulary IS
  // engine-level — mechanics (e.g. a skill that forces discarding a basic
  // card) branch on it directly, so the engine validates its presence.
  kind: "basic" | "trick" | "equipment";
  copies: readonly Readonly<{ suit: Suit; rank: number }>[];
  targets: TargetSpec;
  // omit for always-playable; return false to hide from play-phase options
  playableWhen?: (q: RulesQuery, player: PlayerId) => boolean;
  resolve: (
    ctx: EffectContext,
    targets: PlayerId[],
    card: Readonly<CardInstance>,
  ) => void;
  // meaningful while the card is equipped
  modifiers?: StatModifiers;
  // required for kind "equipment" (validated below); ctx.equip uses this to
  // find and discard whatever currently occupies the slot
  slot?: EquipSlot;
  // grants this trigger skill to the wearer while the card sits in their
  // equipment zone; fireTriggers scans equipment for these each seam
  grantsSkill?: string;
  // rescue-capable: playable into a dying rescue window, restoring 1 toward
  // the deficit; the play does not run resolve
  rescue?: boolean;
}

export interface TriggerBinding {
  at: TimingPoint;
  forced: boolean;
  when: (ctx: TriggerContext) => boolean;
  effect: (ctx: TriggerContext) => void;
}

export interface SkillDef {
  id: string;
  // at most one binding per timing point; omit (or empty) for passive
  // skills (pure markers or stat modifiers)
  triggers?: TriggerBinding[];
  modifiers?: StatModifiers;
}

export interface CharacterDef {
  id: string;
  maxHp: number;
  skills: string[];
  // PUBLIC character data (unlike roles, which are the game's hidden
  // information); opaque to the engine beyond non-emptiness — the four
  // canonical values (north/west/east/neutral) are a base-set convention,
  // not an engine-level vocabulary.
  faction: string;
}

export interface PhaseDef {
  id: string;
  run: (ctx: PhaseContext, player: PlayerId) => void;
}

export interface ModeDef {
  id: string;
  seats: { min: number; max: number };
  phases: PhaseDef[];
  // Sanctioned carve-out from "all mutation via events": setup runs inside
  // Game.create BEFORE the event log starts, as part of initial-state
  // construction. Replay is artifact-based (config + commands re-runs
  // create, hence setup); the event log alone does not capture setup.
  setup: (state: GameState) => void;
  // Decide consequences of a death; game ends iff winners returned.
  // Contract: frames pushed by the SAME call that returns a verdict never
  // run — the game-ended it triggers clears the stack in the pump.
  // Synchronous emits (draw, moveCards, heal) complete; deferred effects
  // (dealDamage, response windows, choices) are silently dropped. Re-entrant
  // chains ARE supported: push frames and return null, and a later onDeath
  // call delivers the verdict.
  onDeath: (ctx: DeathContext, dead: PlayerId) => { winners: PlayerId[] } | null;
}

export interface ContentModule {
  id: string;
  version: string;
  cards?: CardDef[];
  skills?: SkillDef[];
  characters?: CharacterDef[];
  modes?: ModeDef[];
}

export class Registry {
  private cards = new Map<string, CardDef>();
  private skills = new Map<string, SkillDef>();
  private characters = new Map<string, CharacterDef>();
  private modes = new Map<string, ModeDef>();
  readonly moduleVersions: { id: string; version: string }[] = [];

  private addAll<T extends { id: string }>(
    map: Map<string, T>,
    items: T[] | undefined,
    kind: string,
  ): void {
    for (const item of items ?? []) {
      if (map.has(item.id)) throw new Error(`duplicate ${kind} id ${item.id}`);
      map.set(item.id, item);
    }
  }

  load(m: ContentModule): void {
    this.addAll(this.cards, m.cards, "card");
    this.addAll(this.skills, m.skills, "skill");
    this.addAll(this.characters, m.characters, "character");
    this.addAll(this.modes, m.modes, "mode");
    this.moduleVersions.push({ id: m.id, version: m.version });
  }

  validate(): void {
    for (const c of this.cards.values()) {
      if (!c.kind) throw new Error(`card ${c.id} needs a non-empty kind`);
      if (c.kind === "equipment" && !c.slot)
        throw new Error(`equipment card ${c.id} needs a slot`);
      if (c.kind !== "equipment" && c.slot)
        throw new Error(`non-equipment card ${c.id} declares a slot`);
      if (c.grantsSkill && !this.skills.has(c.grantsSkill))
        throw new Error(`card ${c.id} grants unknown skill ${c.grantsSkill}`);
      if (c.kind !== "equipment" && c.grantsSkill)
        throw new Error(`non-equipment card ${c.id} grants a skill`);
    }
    for (const c of this.characters.values()) {
      if (!c.faction) throw new Error(`character ${c.id} needs a non-empty faction`);
      if (new Set(c.skills).size !== c.skills.length)
        throw new Error(`character ${c.id} lists a skill twice`);
      for (const s of c.skills)
        if (!this.skills.has(s))
          throw new Error(`character ${c.id} references unknown skill ${s}`);
    }
    for (const s of this.skills.values()) {
      const seen = new Set<string>();
      for (const b of s.triggers ?? []) {
        if (seen.has(b.at)) throw new Error(`skill ${s.id} binds ${b.at} twice`);
        seen.add(b.at);
      }
    }
  }

  private get<T>(map: Map<string, T>, id: string, kind: string): T {
    const v = map.get(id);
    if (!v) throw new Error(`unknown ${kind} ${id}`);
    return v;
  }

  card(id: string): CardDef {
    return this.get(this.cards, id, "card");
  }
  skill(id: string): SkillDef {
    return this.get(this.skills, id, "skill");
  }
  character(id: string): CharacterDef {
    return this.get(this.characters, id, "character");
  }
  mode(id: string): ModeDef {
    return this.get(this.modes, id, "mode");
  }
  allCards(): CardDef[] {
    return [...this.cards.values()];
  }
  hasRescueCards(): boolean {
    return [...this.cards.values()].some((c) => c.rescue === true);
  }
}

export function buildRegistry(modules: ContentModule[]): Registry {
  const r = new Registry();
  for (const m of modules) r.load(m);
  r.validate();
  return r;
}
