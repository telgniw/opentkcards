import { createGameServer } from "./server.js";

const usage = "usage: main.ts [--port <number>] [--host <address>] [--replays <dir>]";

const argValue = (flag: string): string | undefined => {
  const i = process.argv.indexOf(`--${flag}`);
  if (i < 0) return undefined;
  const v = process.argv[i + 1];
  if (v === undefined) {
    console.error(`missing value for --${flag}`);
    console.error(usage);
    process.exit(2);
  }
  return v;
};
const num = (flag: string, dflt: number): number => {
  const v = argValue(flag);
  if (v === undefined) return dflt;
  const n = Number(v);
  if (!Number.isFinite(n)) {
    console.error(`invalid --${flag}`);
    console.error(usage);
    process.exit(2);
  }
  return n;
};
const strArg = (flag: string, dflt: string): string => argValue(flag) ?? dflt;

const host = strArg("host", "127.0.0.1");
// exposing the server beyond this machine is an explicit choice — warn once
if (!["127.0.0.1", "localhost", "::1"].includes(host))
  console.warn(`warning: binding ${host} exposes the server beyond this machine`);

const server = await createGameServer({
  port: num("port", 8080),
  host,
  replaysDir: strArg("replays", "./replays"),
});
console.log(`opencards server listening on ${host}:${server.port}`);
console.log("stop with ctrl-c");
