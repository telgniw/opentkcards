// Replays an artifact through the engine (public API only) and traces every
// played card's fate. End-of-game resolution leftovers are informational,
// not failures: a game-ending card legitimately stays in the zone (E6).
import {
  replayToGame,
  type ContentModule,
  type PlayerId,
  type ReplayArtifact,
} from "@opencards/engine";

export interface PlayFate {
  eventIndex: number;
  player: PlayerId;
  defId: string;
  // card type from the registry (basic/trick/equipment); for programmatic
  // report consumers — formatReport does not render it
  type: string;
  card: number; // instanceId
  targets: PlayerId[];
  exit: { eventIndex: number; zone: string; owner?: PlayerId; reason: string } | null;
  atGameEnd: boolean; // no exit, but the game ended with it in resolution
}

export interface ResponsePlay {
  eventIndex: number;
  by: PlayerId;
  cards: number[];
  defIds: string[];
}

export interface AuditReport {
  finished: boolean;
  winners: string[];
  commands: number;
  events: number;
  conservation: { counted: number; expected: number; ok: boolean };
  leftovers: string[]; // defId#instanceId still in resolution at game end
  stranded: PlayFate[]; // plays with no exit that are NOT end-of-game leftovers
  plays: PlayFate[];
  responses: ResponsePlay[];
}

export function auditArtifact(artifact: ReplayArtifact, content: ContentModule[]): AuditReport {
  const game = replayToGame(artifact, content);
  const log = game.eventLog;
  const s = game.state;

  // instanceId -> defId from every zone of the final state
  const zones = [s.draw, s.discard, s.resolution, ...s.players.flatMap((p) => [p.hand, p.equipment, p.delayed])];
  const finalCards = zones.flat();
  const defOf = new Map(finalCards.map((c) => [c.instanceId, c.defId]));

  const endResolution = new Set(s.resolution.map((c) => c.instanceId));
  const plays: PlayFate[] = [];
  const responses: ResponsePlay[] = [];

  for (let i = 0; i < log.length; i++) {
    const e = log[i]!;
    if (e.t === "card-played") {
      let exit: PlayFate["exit"] = null;
      for (let j = i + 1; j < log.length; j++) {
        const m = log[j]!;
        if (m.t === "cards-moved" && m.from.zone === "resolution" && m.cards.includes(e.card)) {
          exit = {
            eventIndex: j,
            zone: m.to.zone,
            owner: "owner" in m.to ? m.to.owner : undefined,
            reason: m.reason,
          };
          break;
        }
      }
      plays.push({
        eventIndex: i,
        player: e.player,
        defId: e.defId,
        type: game.registry.card(e.defId).kind,
        card: e.card,
        targets: [...e.targets],
        exit,
        atGameEnd: exit === null && endResolution.has(e.card),
      });
    }
    // "response" is the asked player's own satisfied contribution;
    // "guard-response" is a delegation skill's own sub-poll (e.g. base-set's
    // lord-guard) — a volunteer paying from THEIR hand on the asked player's
    // behalf (see engine/ctx.ts's ResponseWindowOptions.reason). Both are
    // real response-window contributions and belong in this tally. Other C3
    // move reasons (the judgment family, raid, attack-toll-cost/void,
    // attack-divert-cost) are direct effects with no response-window demand
    // behind them — not a "response" at all — so they stay out of it.
    if (
      e.t === "cards-moved" &&
      (e.reason === "response" || e.reason === "guard-response") &&
      e.from.zone === "hand"
    ) {
      responses.push({
        eventIndex: i,
        by: e.from.owner,
        cards: [...e.cards],
        // defensive: unreachable in normal flow (cards are never destroyed,
        // so every instanceId appears in some final-state zone)
        defIds: e.cards.map((id) => defOf.get(id) ?? "?"),
      });
    }
  }

  // defense-in-depth: the engine's per-event checkInvariants already
  // guarantees conservation whenever replayToGame succeeds
  const expected = game.registry.allCards().reduce((n, def) => n + def.copies.length, 0);
  return {
    finished: game.finished,
    winners: [...game.winners],
    commands: artifact.commands.length,
    events: log.length,
    conservation: { counted: finalCards.length, expected, ok: finalCards.length === expected },
    leftovers: s.resolution.map((c) => `${c.defId}#${c.instanceId}`),
    stranded: plays.filter((p) => !p.exit && !p.atGameEnd),
    plays,
    responses,
  };
}

export function formatReport(r: AuditReport): string[] {
  const lines: string[] = [];
  lines.push(`finished=${r.finished} winners=${r.winners.join(",")}`);
  lines.push(`commands=${r.commands} events=${r.events}`);
  lines.push(`conservation ${r.conservation.counted}/${r.conservation.expected}${r.conservation.ok ? " OK" : " VIOLATED"}`);
  lines.push(`plays=${r.plays.length} responses=${r.responses.length} stranded=${r.stranded.length}`);
  if (r.leftovers.length > 0)
    lines.push(`end-of-game resolution leftover (informational, E6): ${r.leftovers.join(" ")}`);
  for (const p of r.plays) {
    const exit = p.exit
      ? `exit@${p.exit.eventIndex} ${p.exit.zone}${p.exit.owner ? ":" + p.exit.owner : ""} (${p.exit.reason})`
      : p.atGameEnd
        ? "in resolution at game end"
        : "STRANDED";
    const tgt = p.targets.length ? ` -> ${p.targets.join(",")}` : "";
    lines.push(`play@${p.eventIndex} ${p.player} ${p.defId}#${p.card}${tgt} ${exit}`);
  }
  for (const resp of r.responses)
    lines.push(`response@${resp.eventIndex} ${resp.by}: ${resp.defIds.map((d, i) => `${d}#${resp.cards[i]}`).join(" ")}`);
  return lines;
}
