# @opencards/engine

Headless, deterministic, event-sourced engine for hidden-role card games.
The engine drives play by asking agents to answer questions it enumerates
itself; agents never guess at legal moves. Game content — cards, skills,
characters, and modes — is a plugin supplied at startup, not baked into
the engine.

## Quick start

```ts
import { Game, type ContentModule } from "@opencards/engine";

const content: ContentModule = {
  id: "demo",
  version: "0.0.1",
  cards: [
    {
      id: "draw-two",
      type: "basic",
      copies: [{ suit: "heart", rank: 1 }, { suit: "heart", rank: 2 }],
      targets: { count: 0 },
      resolve: (ctx) => ctx.draw(ctx.self, 2),
    },
  ],
  characters: [{ id: "vanilla", maxHp: 4, skills: [] }],
  modes: [
    {
      id: "demo-mode",
      seats: { min: 2, max: 2 },
      setup: () => {},
      phases: [
        { id: "draw", run: (ctx, p) => ctx.draw(p, 2) },
        { id: "play", run: (ctx, p) => ctx.playLoop(p) },
      ],
      onDeath: () => null,
    },
  ],
};

const game = Game.create({
  content: [content],
  mode: "demo-mode",
  players: [
    { id: "alice", character: "vanilla" },
    { id: "bob", character: "vanilla" },
  ],
  seed: 1,
});

const question = game.pending!;
const pass = question.options.find((o) => o.id === "pass")!;
game.submit({ player: question.to, questionId: question.id, optionId: pass.id });

console.log(game.eventLog.length);
```

## Core concepts

### Commands and questions

The engine never blocks waiting on input from outside itself: at any
time there is at most one pending question, exposed as `game.pending`.
A question enumerates every legal option; callers answer by submitting
one of those option ids, never a freeform move. Illegal moves are
structurally unrepresentable, not merely rejected after the fact.

### Events and replay

All state mutation flows through a single path — applying an event to
the game state — with two narrow determinism-preserving carve-outs:
mode setup during game creation and the in-place reshuffle ordering.
A seed plus the full command sequence reproduces the event log
bit-for-bit, so a game is fully described by its config and its
commands. That pair is the replay artifact — enough to reconstruct and
re-verify any game after the fact.

### Resolution stack and response windows

Card effects, triggers, and response windows run on a stack of frames
rather than a flat sequence, so effects can nest: a response can itself
be answered by another response. Negation chains resolve LIFO, each new
response window sitting above the one it interrupts, so the last card
played is the first to resolve.

### Triggers

Skills fire at fixed timing points: before or after a card is played,
before or after damage is applied, on death. Forced triggers fire
automatically; optional ones ask their owner to opt in. Firing order is
deterministic — seat order starting from the active player, then each
character's skills in the order listed on the character.

### Visibility

Agents never see the raw game state or event log. They receive a
PlayerView, which reports other players' hands as counts rather than
contents, and includes the pending question only when it is addressed
to that player, cloned so an agent cannot mutate engine state through
it.

### Agents

Anything that answers questions implements the Agent interface:
`decide(view, question) => Promise<AgentAnswer>`. Human network
clients, scripted test bots, and model-driven AIs are interchangeable
from the engine's point of view. The engine ships RandomAgent as a
reference implementation that answers uniformly at random, usable
directly as a test or fallback bot or as a template for real agents.

## Content API

Four shapes define a content module, mirroring `src/content.ts`:

- CardDef: id, type (basic, trick, or equipment), copies (suit/rank
  pairs), targets (a TargetSpec count and optional filter),
  playableWhen (optional legality check), resolve (the effect).
- SkillDef: id, triggers (a list of TriggerBinding — at a TimingPoint,
  forced, when a guard, effect — at most one binding per timing point),
  modifiers.
- CharacterDef: id, maxHp, skills (a list of skill ids).
- ModeDef: id, seats (min/max), phases (a PhaseDef list), setup (runs
  once before the event log starts), onDeath (decides winners).

Effect code (resolve, effect) mutates only through the ctx facade. The
hooks that receive raw state (playableWhen, targets.filter, onDeath)
are read-only: mutating there silently breaks determinism. Only a
mode's setup may mutate state directly.

## Context facade

Effect code receives a context object and mutates game state only
through it. Card resolve gets an EffectContext; skills get a
TriggerContext; phase run functions get a PhaseContext. All three are
built in `src/ctx.ts`.

### EffectContext

- `self`: id of the player whose effect is running.
- `alivePlayers()`: ids of alive players in seat order.
- `handOf(player)`: that player's hand, read-only.
- `hpOf(player)`: that player's current hp.
- `distance(from, to)`: seat distance between two players.
- `draw(player, n)`: draw n cards; an empty draw pile reshuffles the
  discard, and the draw fizzles if both piles are empty.
- `dealDamage(target, amount, source?)`: queue damage; source defaults
  to self, and damage triggers fire around the application.
- `moveCards(cards, from, to, reason)`: move card instances between
  zones.
- `openResponseWindow(opts)`: ask responders in order to play a card
  matching `opts.accept`; `onPlayed` or `onAllDeclined` decides the
  outcome. Windows nest LIFO.
- `chooseOption(player, prompt, choices, onChosen)`: ask a player to
  pick one choice; `onChosen` receives the picked id.
- `equipmentOf(player)`: that player's equipped cards, read-only.
- `heal(player, amount)`: raise hp toward maxHp; a no-op past maxHp or
  on a dead player.
- `randomHandCard(player)`: a deterministic blind pick from a hand
  (consumes `state.rng`); null when the hand is empty.
- `equip(card)`: move an equipped-type card from resolution into the
  caster's matching slot, discarding whatever already occupies it.
- `characterOf(player)`, `maxHpOf(player)`, `inResolution(instanceId)`,
  `playsThisPlayPhase(player, defId)`: read helpers so trigger and
  effect code can express conditions without touching state directly.

### TriggerContext

Extends EffectContext; passed to a skill's when and effect.

- `owner`: id of the skill's owner.
- Payload for the firing timing point, when applicable: `damage` (a
  DamagePayload), `playedCard` (player, card, targets, and cancelled on
  the after seam), `dying` (the dying player), `phase` (id, player, and
  a mutable `skipped` flag for on-phase-start).

### PhaseContext

Extends EffectContext; passed to a phase's run function.

- `playLoop(player)`: run the play-or-pass loop for that player.
- `enforceHandLimit(player, limit)`: force discards down to limit.

### DeathContext

Extends EffectContext; passed to a mode's `onDeath`. `self` is bound to
the dying player, so ops must name their player explicitly.

- `state`: read-only raw GameState, for the role and win-condition
  reads a filtered facade cannot express.
- `killer`: whoever dealt the killing blow, or null; may already be
  dead, since a deathrattle can kill them before cleanup runs.

### DamagePayload

The `damage` payload carries source (player id or null), target,
amount, and applied. before-damage-applied skills receive it by
reference and may modify amount or target; the engine re-reads both
when applying, so mutation in that window is honored. applied is set
true only if damage actually landed, before after-damage-applied
fires, letting after-damage skills tell landed damage from a no-op.

### Rescue windows

When lethal damage would drop a player to 0 hp and any loaded content
defines a `rescue`-flagged card, a rescue window opens before death is
declared: alive players in seat order starting at the dying player may
each play any number of rescue cards, one deficit point per card, until
the deficit clears (hp resets to 1) or everyone passes.

### Timing points

The TimingPoint values that fire today:

- `before-card-played`: after the card leaves hand and card-played is
  emitted, before resolve runs; a trigger may cancel the card by
  moving it out of the resolution zone.
- `after-card-played`: after the card resolved (or was cancelled) and
  left resolution; the payload's cancelled flag distinguishes the two.
- `before-damage-applied`: before damage lands; the DamagePayload
  modification window.
- `after-damage-applied`: after the damage frame completes, including
  no-op damage (applied false); skipped if the blow ended the game.
- `on-death`: after player-died is emitted, while the dying player's
  zones are still intact; their own forced skills still fire.
- `on-phase-start`: before a phase's run function executes; a skill may
  set `ctx.phase.skipped = true` to void the phase body (start/end
  events still pair; nothing inside the phase runs).

Targeting timing points arrive with a later milestone, when content
drives them.

### StatModifiers

`CardDef.modifiers` (meaningful while equipped) and `SkillDef.modifiers`
(passive) both take a StatModifiers object, summed across every source
a player holds: `distanceFromOthers` (added to the distance others
compute toward this player), `distanceToOthers` (added to the distance
this player computes toward others), `attackRange` (attack range
contribution; effective range is the max across contributions, floored
at 1).

### RulesQuery

Read-only facade for `playableWhen` and target `filter` predicates;
deliberately does not expose GameState. `hpOf`, `maxHpOf`, `characterOf`,
`distance`, `attackRange`, `usesThisPlayPhase` (proactive plays only),
and `playsThisPlayPhase` (proactive and reactive) mirror the same-named
EffectContext reads, so predicate code and effect code share one mental
model of state.

## Determinism contract

A seed plus a command sequence reproduces the event log bit-identically
on every run. Everything random in the engine or in content code must
flow through `state.rng`; nothing may read wall-clock time or any other
external source of nondeterminism. Randomness or timing decisions in
content code that bypass `state.rng` break replay and void the
contract.

## Status

This package is the engine core: content-free, with fixture content used
for its own tests and simulation. The first real card set lives in
`packages/base-set`. The API is 0.x and may change without notice.
