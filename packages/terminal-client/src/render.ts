import type { CardInstance, PlayerView, QuestionContext, QuestionOption } from "@opencards/server";

export const cardLabel = (c: CardInstance): string => `${c.defId}#${c.instanceId}(${c.suit}${c.rank})`;

const cardRef = (v: PlayerView, id: number): string => {
  const c = v.yourHand.find((h) => h.instanceId === id);
  return c ? cardLabel(c) : `#${id}`;
};

export function renderResolution(v: PlayerView): string[] {
  return v.resolution.map((r, i) => {
    const tgt = r.targets.length ? ` -> ${r.targets.join(",")}` : "";
    return `${"  ".repeat(i)}resolving: ${cardLabel(r.card)} by ${r.playedBy ?? "?"}${tgt}`;
  });
}

export function renderView(v: PlayerView, names?: Map<number, string>): string {
  const lines: string[] = [];
  const turn = v.turn ? `turn: ${v.turn.active} / ${v.turn.phase}` : "no turn";
  lines.push(`--- ${turn} | draw pile ${v.drawPileCount} ---`);
  lines.push(...renderResolution(v));
  for (const s of v.seats) {
    const you = s.player === v.you ? "*" : " ";
    const role = s.role ?? "?";
    const eq = s.equipment.map((c) => c.defId).join(",") || "-";
    const dead = s.alive ? "" : " DEAD";
    // lobby names live only in room-state; the caller passes the latest map
    const who = names?.get(s.seat);
    lines.push(
      `${you}seat ${s.seat} ${s.player}${who ? `=${who}` : ""} [${s.character.id}] hp ${s.hp}/${s.maxHp} hand ${s.handCount} eq ${eq} role ${role}${dead}`,
    );
  }
  lines.push(`your hand: ${v.yourHand.map((c) => `${c.defId}(${c.suit}${c.rank})`).join(" ") || "empty"}`);
  if (v.finished) lines.push(`GAME OVER - winners: ${v.winners.join(", ")}`);
  return lines.join("\n");
}

// one line naming what a question is about; null when there is no context
export function describeContext(c: QuestionContext | undefined): string | null {
  if (!c) return null;
  const parts: string[] = [];
  if (c.card) {
    let s = cardLabel(c.card);
    if (c.source) s += ` by ${c.source}`;
    if (c.targets?.length) s += ` -> ${c.targets.join(",")}`;
    parts.push(s);
  } else {
    if (c.source) parts.push(`by ${c.source}`);
    if (c.targets?.length) parts.push(`-> ${c.targets.join(",")}`);
  }
  if (c.via) parts.push(`via ${c.via}`);
  if (c.needed !== undefined) parts.push(`need ${c.needed}`);
  if (c.amount !== undefined) parts.push(`damage ${c.amount}`);
  return parts.length ? `  about: ${parts.join(" | ")}` : null;
}

// options reference cards by instance id; show the physical card (suit and
// rank matter: black-guard armor, heart fodder for damage-redirect, ...)
export function describeOption(v: PlayerView, a: QuestionOption["action"]): string {
  switch (a.type) {
    case "play-card":
      return `play ${cardRef(v, a.card)}${a.targets.length ? " -> " + a.targets.join(",") : ""}`;
    case "respond-card":
      return `respond ${cardRef(v, a.card)}`;
    case "choose":
      return `choose ${a.value}`;
    case "pass":
      return "pass";
    default: {
      const _exhaustive: never = a;
      return `?${(_exhaustive as { type: string }).type}`;
    }
  }
}

export function renderQuestion(v: PlayerView): string | null {
  const q = v.pending?.question;
  if (!q) return null;
  const about = describeContext(q.context);
  const opts = q.options
    .map((o, i) => `  [${i + 1}] ${o.label} (${describeOption(v, o.action)})`)
    .join("\n");
  return `${q.prompt} (${q.kind})\n${about ? about + "\n" : ""}${opts}`;
}
