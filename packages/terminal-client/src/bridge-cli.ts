import { startBridge } from "./bridge.js";

const argVal = (flag: string): string | undefined => {
  const i = process.argv.indexOf(`--${flag}`);
  return i < 0 ? undefined : process.argv[i + 1];
};

const create = argVal("create");
const join = argVal("join");
if (!create && !join) {
  console.error(
    "usage: pnpm --filter @opencards/terminal-client bridge -- ( --join CODE | --create N ) [--url ws://...] [--dir files] [--name X]",
  );
  process.exit(2);
}

startBridge({
  url: argVal("url") ?? "ws://127.0.0.1:8080",
  dir: argVal("dir") ?? ".",
  name: argVal("name") ?? "claude",
  create: create ? Number(create) : undefined,
  join,
  onExit: (code) => process.exit(code),
});
