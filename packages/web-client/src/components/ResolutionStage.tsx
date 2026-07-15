import { useState } from "react";
import type { PlayerView } from "@opencards/server";
import { cardLabel, nameResolver } from "../context.js";
import { t } from "../labels.js";
import { CardFace } from "./CardFace.js";

export function ResolutionStage({ view }: { view: PlayerView }) {
  const stack = [...view.resolution].reverse();
  const nameOf = nameResolver(view);
  return (
    <div className="stage">
      <div className="label">{t("ui.resolving")}</div>
      {stack.length === 0 && <div className="dim">—</div>}
      {stack.map((r, i) => (
        <div className="resolving" key={r.card.instanceId} style={{ marginLeft: (stack.length - 1 - i) * 14 }}>
          <CardFace card={r.card} small />
          <div className="attr">
            {cardLabel(r.card)} by <span className="pid">{r.playedBy ? nameOf(r.playedBy) : "?"}</span>
            {r.targets.length > 0 && (
              <>
                {" → "}
                {r.targets.map((p, j) => (
                  <span className="pid" key={p}>
                    {j > 0 ? ", " : ""}
                    {nameOf(p)}
                  </span>
                ))}
              </>
            )}
          </div>
        </div>
      ))}
      <Piles view={view} />
    </div>
  );
}

// Draw count plus discard pile: top three cards visible, click to expand
// the full pile (spec: "top cards visible, click to expand").
function Piles({ view }: { view: PlayerView }) {
  const [expanded, setExpanded] = useState(false);
  const pile = view.discardPile;
  const shown = expanded ? pile : pile.slice(-3);
  return (
    <div className="piles">
      <div>
        {t("ui.draw-pile")} {view.drawPileCount} ·{" "}
        <span className="pile-toggle" onClick={() => setExpanded(!expanded)} role="button">
          {t("ui.discard-pile")} {pile.length} {expanded ? "▾" : "▸"}
        </span>
      </div>
      {shown.length > 0 && (
        <div className="pile-cards dim">{[...shown].reverse().map(cardLabel).join(", ")}</div>
      )}
    </div>
  );
}
