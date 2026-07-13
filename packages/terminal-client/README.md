# @opencards/terminal-client

Throwaway debug client for the server. No tests, no compatibility
promise; it is deleted when the web client lands.

## Run

    pnpm --filter @opencards/terminal-client start -- --name yi --create 4
    pnpm --filter @opencards/terminal-client start -- --name guest --join CODE
    pnpm --filter @opencards/terminal-client start -- --resume CODE --token TOKEN

Add `--url ws://host:port` to point at a server other than the default
`ws://127.0.0.1:8080`.

The host types `start` to fill remaining seats with bots and begin.
Questions render as numbered options; answer by typing the number.
