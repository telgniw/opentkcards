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
from the engine's point of view.

## Content API

Four shapes define a content module, mirroring `src/content.ts`:

- CardDef: id, type (basic, trick, or equipment), copies (suit/rank
  pairs), targets (a TargetSpec count and optional filter),
  playableWhen (optional legality check), resolve (the effect).
- SkillDef: id, at (a TimingPoint), forced, when (a guard), effect.
- CharacterDef: id, maxHp, skills (a list of skill ids).
- ModeDef: id, seats (min/max), phases (a PhaseDef list), setup (runs
  once before the event log starts), onDeath (decides winners).

Effect code (resolve, effect) mutates only through the ctx facade. The
hooks that receive raw state (playableWhen, targets.filter, onDeath)
are read-only: mutating there silently breaks determinism. Only a
mode's setup may mutate state directly.

## Determinism contract

A seed plus a command sequence reproduces the event log bit-identically
on every run. Everything random in the engine or in content code must
flow through `state.rng`; nothing may read wall-clock time or any other
external source of nondeterminism. Randomness or timing decisions in
content code that bypass `state.rng` break replay and void the
contract.

## Status

This package is milestone 1: engine core plus fixture content used for
tests and simulation. A real card set arrives in a later milestone. The
API is 0.x and may change without notice.
