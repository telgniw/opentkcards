export const ENGINE_VERSION = "0.0.3";
export { Game, type GameConfig, type SubmitResult } from "./game.js";
export {
  buildRegistry,
  type Registry, // type-only: buildRegistry is the sole construction path
  type CardDef,
  type CharacterDef,
  type ContentModule,
  type EquipSlot,
  type ModeDef,
  type PhaseDef,
  type SkillDef,
  type StatModifiers,
  type TargetSpec,
  type TriggerBinding,
} from "./content.js";
export type {
  DamagePayload,
  DeathContext,
  EffectContext,
  PhaseContext,
  ResponseWindowOptions,
  TriggerContext,
} from "./ctx.js";
export type {
  CardInstance,
  GameEvent,
  PlayerId,
  Suit,
  ZoneRef,
} from "./events.js";
export type {
  ChosenAction,
  Command,
  Question,
  QuestionOption,
} from "./questions.js";
export type { CommandError, CommandErrorCode, ContentPhase } from "./errors.js";
export { ContentError } from "./errors.js";
export type { TimingPoint } from "./triggers.js";
export type { PlayerView, SeatView } from "./view.js";
export type { Agent, AgentAnswer } from "./agent.js";
export { RandomAgent } from "./random-agent.js";
export type { RulesQuery } from "./query.js";
export { rngInt, seedRng, shuffle, type RngState } from "./rng.js";
// effectiveDistance/attackRange are deliberately NOT exported: content reads
// distance and range through the RulesQuery/EffectContext facades only.
