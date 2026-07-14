# @opencards/terminal-client

Debug client for the server. No compatibility promise; it is kept as a
development tool alongside future clients.

## Run

    pnpm --filter @opencards/terminal-client start -- --name yi --create 4
    pnpm --filter @opencards/terminal-client start -- --name guest --join CODE
    pnpm --filter @opencards/terminal-client start -- --resume CODE --token TOKEN

Add `--url ws://host:port` to point at a server other than the default
`ws://127.0.0.1:8080`.

The host types `start` to fill remaining seats with bots and begin.
Questions render as numbered options; answer by typing the number.

## Agent bridge

    pnpm --filter @opencards/terminal-client bridge -- --join CODE --dir /tmp/seat

Holds a protocol seat and mirrors it to files so an external process (an
LLM, a script) can play. `pending.json` holds the current question with
its structured context and a rendered board; `game.log` narrates the
game with the same renderer the interactive client uses; answers are
read from `answer.txt` as `<questionId> <optionNumber>`. Single-option
questions are submitted automatically. Flags: `--create N` instead of
`--join CODE`, `--url ws://...` (default 127.0.0.1:8080), `--dir`
(default current directory, created if missing), `--name X` (default
claude).
