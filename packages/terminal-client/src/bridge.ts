// WebSocket bridge for an LLM-driven seat: keeps the connection alive,
// mirrors state to files, and forwards answers written by an external
// process. File protocol (unchanged from the milestone-3 playtest harness):
//   pending.json  - current question + rendered board, null-ed when answered
//   game.log      - append-only narration for context
//   answer.txt    - the agent writes "<questionId> <optionNumber(1-based)>"
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type PlayerView,
  type Question,
  type ServerMessage,
} from "@opencards/server";
import { describeContext, describeOption, renderView } from "./render.js";
import { Narrator } from "./narrate.js";

export interface BridgeOptions {
  url: string;
  dir: string;
  name: string;
  create?: number; // seat count: create a room instead of joining
  join?: string; // room code
  pollMs?: number; // answer.txt poll interval, default 400
  onExit: (code: number) => void; // called instead of process.exit
}

export interface BridgeHandle {
  close(): void;
}

export function startBridge(opts: BridgeOptions): BridgeHandle {
  const F = (f: string) => join(opts.dir, f);
  const log = (line: string) => {
    appendFileSync(F("game.log"), line + "\n");
    console.log(line);
  };

  const ws = new WebSocket(opts.url);
  const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
  const narrator = new Narrator();

  let currentQ: Question | null = null;
  let lastAnswerRaw = "";
  let closed = false;

  const writePending = (v: PlayerView | null) => {
    const q = v?.pending?.question ?? null;
    currentQ = q;
    if (!v || !q) {
      writeFileSync(F("pending.json"), "null\n");
      return;
    }
    writeFileSync(
      F("pending.json"),
      JSON.stringify(
        {
          questionId: q.id,
          kind: q.kind,
          prompt: q.prompt,
          context: q.context ?? null,
          about: describeContext(q.context),
          options: q.options.map((o, i) => `[${i + 1}] ${o.label} (${describeOption(v, o.action)})`),
          board: renderView(v).split("\n"),
        },
        null,
        1,
      ) + "\n",
    );
  };

  const finish = (code: number) => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    try {
      ws.close();
    } catch {
      /* already closed */
    }
    opts.onExit(code);
  };

  ws.onopen = () => {
    send({ t: "hello", protocolVersion: PROTOCOL_VERSION });
    if (opts.create !== undefined) send({ t: "create-room", name: opts.name, seatCount: opts.create });
    else send({ t: "join-room", code: opts.join!, name: opts.name });
  };

  ws.onmessage = (ev) => {
    const m = JSON.parse(String(ev.data)) as ServerMessage;
    switch (m.t) {
      case "welcome":
        log(`WELCOME room=${m.code} seat=${m.seat} token=${m.sessionToken}`);
        break;
      case "room-state":
        log(
          `ROOM ${m.phase}: ` +
            m.players
              .map((p) => `${p.seat}:${p.name}${p.bot ? "(bot)" : ""}${p.connected ? "" : "(away)"}`)
              .join(" "),
        );
        break;
      case "view": {
        for (const line of narrator.update(m.view)) log(line);
        for (const line of renderView(m.view).split("\n")) log(line);
        if (m.view.finished) {
          log(`GAME OVER winners=${m.view.winners.join(",")}`);
          writePending(null);
          finish(0);
          return;
        }
        writePending(m.view);
        const q = m.view.pending?.question;
        if (q) {
          const about = describeContext(q.context);
          log(`QUESTION ${q.id} ${q.kind}${about ? ` |${about.replace("  about:", "")}` : ""}`);
          q.options.forEach((o, i) => log(`  [${i + 1}] ${o.label} (${describeOption(m.view, o.action)})`));
        } else if (m.view.pending) {
          log(`WAITING on ${m.view.pending.to}`);
        }
        break;
      }
      case "error":
        log(`ERROR [${m.code}] ${m.message}`);
        if (m.code === "room-crashed" || m.code === "protocol-mismatch" || m.code === "unknown-room") finish(1);
        break;
      case "superseded":
        log("SUPERSEDED");
        finish(0);
        break;
    }
  };
  ws.onclose = () => {
    if (!closed) {
      log("CONNECTION CLOSED");
      finish(0);
    }
  };

  // answer intake: poll answer.txt for "<questionId> <1-basedOption>"
  const timer = setInterval(() => {
    if (!currentQ || !existsSync(F("answer.txt"))) return;
    const raw = readFileSync(F("answer.txt"), "utf8").trim();
    if (!raw || raw === lastAnswerRaw) return;
    const [qid, numStr] = raw.split(/\s+/);
    if (qid !== currentQ.id) return; // stale answer for an old question
    const opt = currentQ.options[Number(numStr) - 1];
    lastAnswerRaw = raw;
    if (!opt) {
      log(`BAD ANSWER ${raw} (no such option)`);
      return;
    }
    log(`ANSWERING ${qid} option ${numStr}`);
    send({ t: "answer", questionId: qid!, optionId: opt.id });
    currentQ = null;
    writeFileSync(F("pending.json"), "null\n");
  }, opts.pollMs ?? 400);

  return { close: () => finish(0) };
}
