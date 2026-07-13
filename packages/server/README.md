# @opencards/server

WebSocket game server. Rooms of mixed human and bot seats drive engine
games through the Agent interface; clients receive per-seat filtered view
snapshots and answer the pending question. Finished games persist as
replay artifacts.

## Run

    pnpm --filter @opencards/server start -- --port 8080

Flags: `--port` (default 8080), `--host` (default 127.0.0.1),
`--replays` (default ./replays).

## Protocol

One JSON object per WebSocket message; see `src/protocol.ts` for the
message and error-code unions. Clients send `hello` first and are
stateless renderers of `view` snapshots. Raw game events never cross the
wire.

## Design notes

- Bot seats and the disconnect fallback are injectable Agent factories.
- Seats are shuffled at start so join order never decides the revealed
  leader.
- Replay artifacts reference content by id and version; loading fails
  fast on engine or content version mismatch.
- One socket is a live member of at most one room; transport faults kill
  one socket, never the process.
