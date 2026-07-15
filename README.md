# Open TK Cards

Open TK Cards (working title) is a free, open-source, cross-platform engine
for hidden-role card games, set in the public-domain classic Romance of the
Three Kingdoms. It is a clean-room design: no code, artwork, names, or visual
trade dress from any commercial card game is used.

Status: engine core, base set, multiplayer server, terminal client, and web
client implemented; next: smart AI agents.

## Design

- Event-sourced: player actions are validated commands; every state change is
  an event; a game's event log is its replay.
- Deterministic: seeded randomness; seed plus command sequence reproduces any
  game exactly.
- Non-blocking: the engine always reports which player it awaits and their
  legal options, so human clients, test bots, and future AI opponents are
  interchangeable behind one agent interface.
- Hidden information is structural: agents receive per-player filtered views;
  other players' hands and roles are absent from them.
- Content is a plugin: the engine core contains no specific cards, characters,
  or modes; mods are ordinary TypeScript packages using the public API.

## Packages

pnpm-workspace monorepo. The npm scope `@opencards` is a placeholder pending
the final name.

| Package                    | Purpose                                     |
| -------------------------- | ------------------------------------------- |
| `packages/engine`          | Core rules engine, plugin and agent APIs    |
| `packages/sim`             | Seeded self-play test harness               |
| `packages/base-set`        | Base card set, characters, hidden-role mode |
| `packages/server`          | WebSocket game server                       |
| `packages/terminal-client` | Terminal debug client and agent bridge      |

## Web client

Browser client for the multiplayer server.

    pnpm --filter @opencards/server start      # terminal 1
    pnpm --filter @opencards/web-client dev    # terminal 2

Set `VITE_SERVER_URL` to point the client at a non-default server address.
`pnpm --filter @opencards/web-client build` emits a static bundle in
`packages/web-client/dist/`.

Labels live in a built-in English table; card faces are icon-only by
design. A translation file dropped at
`packages/web-client/public/labels.json` (gitignored) overrides labels at
startup; missing or invalid files are ignored. This drop-in is a
workaround: a designed pack loader is deliberately deferred.

## Clean-room policy

- No trademarks of any commercial game in code, docs, or assets.
- Original artwork and audio only; no tracing or extraction of commercial
  assets.
- Original visual identity: UI, card frames, and iconography designed from
  scratch.
- Neutral vocabulary in code: mechanic-descriptive English IDs that double as
  i18n keys; display names are translation-file content.

## Roadmap

1. Core rules engine (done)
2. Game content design: card list, naming, characters (done)
3. Dedicated server and networking (current)
4. Web client with original visual identity
5. AI opponents

## Licensing

- Code: MIT
- Art and audio assets (future): CC BY-NC-SA 4.0

## Prior art

Feature scope is informed by [QSanguosha](https://github.com/Mogara/QSanguosha)
and [QSanguosha-v2](https://github.com/Mogara/QSanguosha-v2); no code or assets
from them are used.
