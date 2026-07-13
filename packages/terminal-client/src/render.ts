import type { PlayerView } from "@opencards/server";

export function renderView(v: PlayerView, names?: Map<number, string>): string {
  const lines: string[] = [];
  const turn = v.turn ? `turn: ${v.turn.active} / ${v.turn.phase}` : "no turn";
  lines.push(`--- ${turn} | draw pile ${v.drawPileCount} ---`);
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

export function renderQuestion(v: PlayerView): string | null {
  const q = v.pending?.question;
  if (!q) return null;
  // options reference cards by instance id; show the physical card (suit and
  // rank matter: black-guard armor, heart fodder for damage-redirect, ...)
  const cardRef = (id: number) => {
    const c = v.yourHand.find((h) => h.instanceId === id);
    return c ? `${c.defId}(${c.suit}${c.rank})` : `#${id}`;
  };
  const opts = q.options
    .map((o, i) => {
      const a = o.action;
      const detail =
        a.type === "play-card"
          ? `play ${cardRef(a.card)}${a.targets.length ? " -> " + a.targets.join(",") : ""}`
          : a.type === "respond-card"
            ? `respond ${cardRef(a.card)}`
            : a.type === "choose"
              ? `choose ${a.value}`
              : "pass";
      return `  [${i + 1}] ${o.label} (${detail})`;
    })
    .join("\n");
  return `${q.prompt} (${q.kind})\n${opts}`;
}
