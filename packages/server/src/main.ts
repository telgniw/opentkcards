import { createGameServer } from "./server.js";

const num = (flag: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${flag}`);
  if (i < 0) return dflt;
  const v = Number(process.argv[i + 1]);
  if (!Number.isFinite(v)) {
    console.error(`invalid --${flag}`);
    process.exit(2);
  }
  return v;
};
const strArg = (flag: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${flag}`);
  return i < 0 ? dflt : String(process.argv[i + 1]);
};

const server = await createGameServer({
  port: num("port", 8080),
  host: strArg("host", "127.0.0.1"),
  replaysDir: strArg("replays", "./replays"),
});
console.log(`opencards server listening on ${strArg("host", "127.0.0.1")}:${server.port}`);
console.log("stop with ctrl-c");
