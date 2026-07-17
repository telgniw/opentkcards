import { createInterface } from "node:readline/promises";
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from "@opencards/server";
import { Narrator } from "./narrate.js";
import { renderQuestion, renderView } from "./render.js";

const argVal = (flag: string): string | undefined => {
  const i = process.argv.indexOf(`--${flag}`);
  return i < 0 ? undefined : process.argv[i + 1];
};

const url = argVal("url") ?? "ws://127.0.0.1:8080";
const name = argVal("name") ?? "player";
const create = argVal("create"); // seat count
const join = argVal("join"); // room code
const resume = argVal("resume"); // room code, with --token
const token = argVal("token");

if (!create && !join && !(resume && token)) {
  console.error(
    "usage: --name X ( --create 4 | --join CODE | --resume CODE --token TOKEN ) [--url ws://...]",
  );
  process.exit(2);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ws = new WebSocket(url);
// rl's "start" line listener can fire before the socket finishes its async
// open (piped/scripted input arrives faster than the handshake); queue
// instead of throwing InvalidStateError on a not-yet-open socket.
let wsOpen = false;
const queued: ClientMessage[] = [];
const send = (m: ClientMessage) => {
  if (wsOpen) ws.send(JSON.stringify(m));
  else queued.push(m);
};

let answering = false;
let lastQuestionId = "";
let lastView: Extract<ServerMessage, { t: "view" }> | null = null;
// byte-identical views (e.g. a stale re-broadcast) carry no new information:
// skip narration/render entirely rather than repeat them. Mirrors bridge.ts.
let lastViewJson: string | null = null;
// seat -> lobby name, refreshed from every room-state broadcast; after game
// start the seat numbers are the engine seats, so the mapping stays correct
let seatNames = new Map<number, string>();
const narrator = new Narrator();
// once stdin drains (piped input, scripted smoke tests) rl.question() throws
// ERR_USE_AFTER_CLOSE on every further call; without this guard the finally
// block below retries unconditionally, and since the throw is synchronous
// (raised before any await suspends), it never surfaces as Node's usual
// unhandled-rejection crash -- it just recurses forever, silently.
let stdinClosed = false;
rl.on("close", () => {
  stdinClosed = true;
  console.log("stdin closed; further questions cannot be answered from here");
});

async function promptAnswer(): Promise<void> {
  if (answering || !lastView) return;
  const v = lastView.view;
  const q = v.pending?.question;
  if (!q || q.id === lastQuestionId) return;
  // a single option means the engine left no decision (pass-only windows,
  // forced picks): submit it without stopping manual play. Runs even after
  // stdin closes -- no readline involved.
  if (q.options.length === 1) {
    const only = q.options[0]!;
    console.log(renderQuestion(v)!);
    console.log(`(auto: only option for ${q.kind}, submitted ${only.label})`);
    lastQuestionId = q.id;
    send({ t: "answer", questionId: q.id, optionId: only.id });
    return;
  }
  if (stdinClosed) return;
  answering = true;
  try {
    const text = renderQuestion(v)!;
    console.log(text);
    const raw = await rl.question("> ");
    const idx = Number(raw.trim()) - 1;
    const opt = q.options[idx];
    if (!opt) {
      console.log("pick a listed number");
    } else {
      lastQuestionId = q.id;
      send({ t: "answer", questionId: q.id, optionId: opt.id });
    }
  } catch {
    // rl already closed (ERR_USE_AFTER_CLOSE); the "close" listener above
    // already reported it and set stdinClosed -- this is just a safety net.
    stdinClosed = true;
  } finally {
    answering = false;
    if (!stdinClosed) void promptAnswer(); // a newer question may have arrived meanwhile
  }
}

ws.onopen = () => {
  wsOpen = true;
  send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
  if (create) send({ t: "create-room", name, seatCount: Number(create) });
  else if (join) send({ t: "join-room", code: join, name });
  else send({ t: "resume", code: resume!, sessionToken: token! });
  for (const m of queued.splice(0)) send(m);
};

ws.onmessage = (ev) => {
  const m = JSON.parse(String(ev.data)) as ServerMessage;
  switch (m.t) {
    case "welcome":
      console.log(`joined room ${m.code} as seat ${m.seat}`);
      console.log(`resume credential: --resume ${m.code} --token ${m.sessionToken}`);
      if (create) console.log("type 'start' + enter to begin when everyone joined");
      break;
    case "room-state":
      seatNames = new Map(m.players.map((p) => [p.seat, p.name]));
      console.log(
        `[room ${m.phase}] ` +
          m.players.map((p) => `${p.seat}:${p.name}${p.bot ? "(bot)" : ""}${p.connected ? "" : "(away)"}`).join(" "),
      );
      break;
    case "view": {
      const json = JSON.stringify(m.view);
      if (json === lastViewJson) break;
      lastViewJson = json;
      for (const line of narrator.update(m.view)) console.log(line);
      lastView = m;
      console.log(renderView(m.view, seatNames));
      if (m.view.finished) process.exit(0);
      if (m.view.pending && !m.view.pending.question) {
        const seat = Number(m.view.pending.to.slice("seat-".length));
        const who = seatNames.get(seat);
        console.log(`waiting on ${m.view.pending.to}${who ? ` (${who})` : ""}...`);
      }
      void promptAnswer();
      break;
    }
    case "superseded":
      console.log("this seat was resumed from another terminal; exiting");
      process.exit(0);
      break;
    case "error":
      console.error(`server error [${m.code}]: ${m.message}`);
      if (m.code === "room-crashed" || m.code === "protocol-mismatch") process.exit(1);
      // an answer rejection re-prompts the same question
      lastQuestionId = "";
      void promptAnswer();
      break;
  }
};
ws.onclose = () => {
  console.log("connection closed");
  process.exit(0);
};

// host: allow typing 'start' before the game begins
rl.on("line", (line) => {
  if (line.trim() === "start") send({ t: "start-game" });
});
