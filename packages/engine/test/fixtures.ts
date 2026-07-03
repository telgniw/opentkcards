import type { ContentModule } from "../src/content.js";

export const fixtures: ContentModule = {
  id: "fx",
  version: "0.0.1",
  cards: [
    {
      id: "fx-draw2",
      type: "basic",
      copies: [{ suit: "heart", rank: 2 }, { suit: "heart", rank: 3 }],
      targets: { count: 0 },
      resolve: (ctx) => ctx.draw(ctx.self, 2),
    },
    {
      id: "fx-groupdraw",
      type: "trick",
      copies: [{ suit: "club", rank: 4 }],
      targets: { count: 0 },
      resolve: (ctx) => {
        for (const p of ctx.alivePlayers()) ctx.draw(p, 1);
      },
    },
    {
      id: "fx-gift", // exercises the single-target enumeration/threading path
      type: "basic",
      copies: [{ suit: "diamond", rank: 5 }],
      targets: { count: 1 },
      resolve: (ctx, targets) => ctx.draw(targets[0]!, 1),
    },
    // 24 blank cards so draw/discard/reshuffle have material to work with
    {
      id: "fx-blank",
      type: "basic",
      copies: Array.from({ length: 24 }, (_, i) => ({
        suit: (["spade", "heart", "club", "diamond"] as const)[i % 4]!,
        rank: (i % 13) + 1,
      })),
      targets: { count: 0 },
      playableWhen: () => false, // cannot be played; deck filler for now
      resolve: () => {},
    },
  ],
  characters: [{ id: "fx-vanilla", maxHp: 4, skills: [] }],
  modes: [
    {
      id: "fx-mode",
      seats: { min: 2, max: 8 },
      setup: (state) => {
        for (const p of state.players)
          p.role =
            p.seat === 0
              ? { id: "fx-lord", revealed: true }
              : { id: "fx-agent", revealed: false };
      },
      phases: [
        { id: "draw", run: (ctx, p) => ctx.draw(p, 2) },
        { id: "play", run: (ctx, p) => ctx.playLoop(p) },
        {
          id: "discard",
          run: (ctx, p) => ctx.enforceHandLimit(p, ctx.hpOf(p)),
        },
      ],
      onDeath: (state) => {
        const alive = state.players.filter((p) => p.alive);
        return alive.length === 1 ? { winners: [alive[0]!.id] } : null;
      },
    },
  ],
};
