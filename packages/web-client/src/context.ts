import type { CardInstance, PlayerId, PlayerView, QuestionContext, QuestionOption } from "@opencards/server";
import { t } from "./labels.js";

export const SUIT: Record<CardInstance["suit"], string> = {
  spade: "♠",
  heart: "♥",
  diamond: "♦",
  club: "♣",
};

export const suitColor = (s: CardInstance["suit"]): "red" | "black" =>
  s === "heart" || s === "diamond" ? "red" : "black";

export const cardLabel = (c: CardInstance): string =>
  `${t(`card.${c.defId}`)} ${SUIT[c.suit]}${c.rank}`;

// Character is public (only role is hidden) and dealt unique, so it
// identifies a player without leaking information — the id it resolves
// through here is display-only. Falls back to the raw id if the seat is
// somehow unknown (should not happen for a live player id).
export const nameResolver = (view: PlayerView) => (id: PlayerId): string => {
  const s = view.seats.find((seat) => seat.player === id);
  return s ? t(`char.${s.character.id}`) : id;
};

// One line naming what a question is about; null when there is no context.
export function describeContext(c: QuestionContext | undefined, nameOf: (id: PlayerId) => string): string | null {
  if (!c) return null;
  const parts: string[] = [];
  if (c.card) {
    let s = cardLabel(c.card);
    if (c.source) s += ` by ${nameOf(c.source)}`;
    if (c.targets?.length) s += ` → ${c.targets.map(nameOf).join(", ")}`;
    parts.push(s);
  } else {
    if (c.source) parts.push(`by ${nameOf(c.source)}`);
    if (c.targets?.length) parts.push(`→ ${c.targets.map(nameOf).join(", ")}`);
  }
  if (c.via) parts.push(`via ${nameOf(c.via)}`);
  if (c.needed !== undefined) parts.push(`need ${c.needed}`);
  if (c.amount !== undefined) parts.push(`damage ${c.amount}`);
  return parts.length ? parts.join(" · ") : null;
}

// The physical card behind an option (suit and rank matter: black-guard
// armor, heart fodder for damage-redirect, ...). Null when the option
// label alone is the whole story.
export function optionDetail(v: PlayerView, a: QuestionOption["action"], nameOf: (id: PlayerId) => string): string | null {
  const ref = (id: number): string => {
    const c = v.yourHand.find((h) => h.instanceId === id);
    return c ? cardLabel(c) : `#${id}`;
  };
  switch (a.type) {
    case "play-card":
      return `${ref(a.card)}${a.targets.length ? " → " + a.targets.map(nameOf).join(", ") : ""}`;
    case "respond-card":
      return ref(a.card);
    case "choose":
    case "pass":
      return null;
    default: {
      const _exhaustive: never = a;
      return null;
    }
  }
}
