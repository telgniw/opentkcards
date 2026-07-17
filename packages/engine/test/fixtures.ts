import type { ContentModule } from "../src/content.js";
import type { EffectContext } from "../src/ctx.js";

export const fixtures: ContentModule = {
  id: "fx",
  version: "0.0.1",
  cards: [
    {
      id: "fx-draw2",
      kind: "basic",
      copies: [{ suit: "heart", rank: 2 }, { suit: "heart", rank: 3 }],
      targets: { count: 0 },
      resolve: (ctx) => ctx.draw(ctx.self, 2),
    },
    {
      id: "fx-groupdraw",
      kind: "trick",
      copies: [{ suit: "club", rank: 4 }],
      targets: { count: 0 },
      resolve: (ctx) => {
        for (const p of ctx.alivePlayers()) ctx.draw(p, 1);
      },
    },
    {
      id: "fx-gift", // exercises the single-target enumeration/threading path
      kind: "basic",
      copies: [{ suit: "diamond", rank: 5 }],
      targets: { count: 1 },
      resolve: (ctx, targets) => ctx.draw(targets[0]!, 1),
    },
    {
      id: "fx-pick", // exercises ctx.chooseOption / ChooseFrame
      kind: "basic",
      copies: [{ suit: "heart", rank: 4 }],
      targets: { count: 0 },
      resolve: (ctx) =>
        ctx.chooseOption(
          ctx.self,
          "q.pick-draw",
          [
            { id: "draw1", label: "opt.draw1" },
            { id: "draw2", label: "opt.draw2" },
          ],
          (id) => ctx.draw(ctx.self, id === "draw2" ? 2 : 1),
        ),
    },
    {
      id: "fx-zap",
      kind: "basic",
      copies: [{ suit: "spade", rank: 5 }, { suit: "spade", rank: 6 }],
      targets: { count: 1 },
      resolve: (ctx, targets) => {
        const target = targets[0]!;
        ctx.openResponseWindow({
          responders: [target],
          accept: (c) => c.defId === "fx-shield",
          prompt: "q.respond-shield",
          onPlayed: () => {},
          onAllDeclined: () => ctx.dealDamage(target, 1),
        });
      },
    },
    {
      id: "fx-shield",
      kind: "basic",
      copies: [{ suit: "diamond", rank: 8 }, { suit: "diamond", rank: 9 }],
      targets: { count: 0 },
      playableWhen: () => false, // response-only
      resolve: () => {},
    },
    {
      id: "fx-nullify",
      kind: "trick",
      copies: [
        { suit: "club", rank: 10 },
        { suit: "club", rank: 11 },
        { suit: "club", rank: 12 },
      ],
      targets: { count: 0 },
      playableWhen: () => false, // response-only
      resolve: () => {},
    },
    {
      id: "fx-hex",
      kind: "trick",
      copies: [{ suit: "club", rank: 13 }],
      targets: { count: 1 },
      resolve: (ctx, targets) => {
        const target = targets[0]!;
        negatable(ctx, () => ctx.dealDamage(target, 1));
      },
    },
    {
      // Finisher (added when the Task 14 scale sweep found 5-8 player games
      // unwinnable: every other source deals exactly 1, which fx-tough zeroes,
      // making bears immortal — and total throughput was too low to end big
      // tables under the turn cap). 3 damage: bears take 2, games converge.
      id: "fx-bolt",
      kind: "basic",
      copies: [
        { suit: "spade", rank: 7 },
        { suit: "spade", rank: 8 },
        { suit: "heart", rank: 7 },
        { suit: "heart", rank: 8 },
      ],
      targets: { count: 1 },
      resolve: (ctx, targets) => ctx.dealDamage(targets[0]!, 3),
    },
    {
      id: "fx-mount-def",
      kind: "equipment",
      slot: "mount-defense",
      copies: [{ suit: "club", rank: 5 }],
      targets: { count: 0 },
      resolve: (ctx, _t, card) => ctx.equip(card),
      modifiers: { distanceFromOthers: 1 },
    },
    {
      id: "fx-mount-off",
      kind: "equipment",
      slot: "mount-offense",
      copies: [{ suit: "diamond", rank: 1 }],
      targets: { count: 0 },
      resolve: (ctx, _t, card) => ctx.equip(card),
      modifiers: { distanceToOthers: -1 },
    },
    {
      id: "fx-longarm",
      kind: "equipment",
      slot: "weapon",
      copies: [{ suit: "spade", rank: 6 }],
      targets: { count: 0 },
      resolve: (ctx, _t, card) => ctx.equip(card),
      modifiers: { attackRange: 2 },
    },
    {
      id: "fx-plate", // grants fx-tough to its wearer while equipped
      kind: "equipment",
      slot: "armor",
      copies: [{ suit: "club", rank: 2 }],
      targets: { count: 0 },
      resolve: (ctx, _t, card) => ctx.equip(card),
      grantsSkill: "fx-tough",
    },
    // 24 blank cards so draw/discard/reshuffle have material to work with
    {
      id: "fx-blank",
      kind: "basic",
      copies: Array.from({ length: 24 }, (_, i) => ({
        suit: (["spade", "heart", "club", "diamond"] as const)[i % 4]!,
        rank: (i % 13) + 1,
      })),
      targets: { count: 0 },
      playableWhen: () => false, // cannot be played; deck filler for now
      resolve: () => {},
    },
  ],
  skills: [
    {
      id: "fx-tough", // forced: incoming damage reduced by 1
      triggers: [
        {
          at: "before-damage-applied",
          forced: true,
          when: (ctx) =>
            ctx.damage !== undefined &&
            ctx.damage.target === ctx.owner &&
            ctx.damage.amount > 0,
          effect: (ctx) => {
            ctx.damage!.amount -= 1;
          },
        },
      ],
    },
    {
      id: "fx-alert", // optional: when any card is played, owner may draw 1
      triggers: [
        {
          at: "after-card-played",
          forced: false,
          when: (ctx) => ctx.playedCard !== undefined,
          effect: (ctx) => ctx.draw(ctx.owner, 1),
        },
      ],
    },
    {
      id: "fx-legacy", // forced deathrattle: every other player draws 1
      triggers: [
        {
          at: "on-death",
          forced: true,
          when: (ctx) => ctx.dying !== undefined && ctx.dying.player === ctx.owner,
          effect: (ctx) => {
            // zones are intact during the on-death seam (cleanup runs after);
            // the gift only happens if the owner still holds a card, pinning that
            const parting = ctx.handOf(ctx.owner).length;
            for (const p of ctx.alivePlayers()) ctx.draw(p, parting > 0 ? 1 : 0);
          },
        },
      ],
    },
    {
      id: "fx-farsight", // passive: owner sees everyone 1 seat closer
      modifiers: { distanceToOthers: -1 },
    },
    {
      id: "fx-echo", // fires at two timing points of the same damage event
      triggers: [
        {
          at: "before-damage-applied",
          forced: true,
          when: (ctx) => ctx.damage !== undefined && ctx.damage.target === ctx.owner,
          effect: (ctx) => {
            ctx.damage!.amount -= 1;
          },
        },
        {
          at: "after-damage-applied",
          forced: true,
          when: (ctx) =>
            ctx.damage !== undefined &&
            ctx.damage.target === ctx.owner &&
            ctx.damage.applied &&
            ctx.hpOf(ctx.owner) < ctx.maxHpOf(ctx.owner),
          effect: (ctx) => ctx.heal(ctx.owner, 1),
        },
      ],
    },
    {
      // forced: whenever the owner plays a card, they judge the top of the
      // draw pile (ctx.judge) and draw 1 as a keepsake once the verdict
      // lands — a minimal, generic exercise of the judgment op. No
      // modify/claim consumer exists yet (later tasks add those); this
      // fixture only proves reveal -> verdict -> discard wiring through
      // content.
      id: "fx-augur",
      triggers: [
        {
          at: "after-card-played",
          forced: true,
          when: (ctx) => ctx.playedCard !== undefined && ctx.playedCard.player === ctx.owner,
          effect: (ctx) =>
            ctx.judge({
              reason: "judgment",
              onVerdict: () => ctx.draw(ctx.owner, 1),
            }),
        },
      ],
    },
    {
      // optional: T7 contract lock-in for on-card-targeted — when the owner
      // is named among a played card's targets, they may draw 1. Exists to
      // prove the new timing point actually fires (once, after card-played,
      // before the card's own resolve) with player/card/targets reaching
      // content, and that two eligible copies still queue in seat order
      // (fireTriggers's existing rule, just pinned at this new seam too —
      // matters for later base-set characters that share it).
      id: "fx-eyewitness",
      triggers: [
        {
          at: "on-card-targeted",
          forced: false,
          when: (ctx) =>
            ctx.playedCard !== undefined && ctx.playedCard.targets.includes(ctx.owner),
          effect: (ctx) => ctx.draw(ctx.owner, 1),
        },
      ],
    },
    {
      // passive: a suit-override modifier (StatModifiers.suitOverride),
      // spade -> heart, mirrors base-set's spades-as-hearts. No trigger.
      id: "fx-suit-swap",
      modifiers: { suitOverride: { from: "spade", to: "heart" } },
    },
    {
      // optional: T4/T5 contract lock-in for a MODIFY skill (mirrors
      // base-set's later replace-judgment) — swaps the revealed judgment
      // card for the owner's own first hand card. The old card leaves for
      // discard; the swapped-in card becomes the new judgment.card, which
      // JudgmentFrame re-resolves from state.resolution on every read (see
      // JudgmentPayload in ctx.ts), so the frame's verdict step picks up the
      // swap with no further wiring here.
      id: "fx-judge-swap",
      triggers: [
        {
          at: "on-judgment-revealed",
          forced: false,
          when: (ctx) => ctx.judgment !== undefined && ctx.handOf(ctx.owner).length > 0,
          effect: (ctx) => {
            const judgment = ctx.judgment!;
            const replacement = ctx.handOf(ctx.owner)[0]!;
            ctx.moveCards(
              [judgment.card],
              { zone: "resolution" },
              { zone: "discard" },
              "fx-judgment-replaced",
            );
            ctx.moveCards(
              [replacement.instanceId],
              { zone: "hand", owner: ctx.owner },
              { zone: "resolution" },
              "fx-judgment-replacement",
            );
            judgment.card = replacement.instanceId;
          },
        },
      ],
    },
    {
      // optional: T4 contract lock-in for a CLAIM skill (mirrors base-set's
      // later claim-judgment) — moves the FINAL judgment card (post
      // on-judgment-revealed) into the owner's hand when it is their OWN
      // judgment. JudgmentFrame's closing discard stage re-resolves the
      // card from state.resolution and finds nothing there, so it silently
      // skips the discard move (see judgment.ts's "discard" stage).
      id: "fx-judge-claim",
      triggers: [
        {
          at: "after-judgment",
          forced: false,
          when: (ctx) =>
            ctx.judgment !== undefined &&
            ctx.judgment.player === ctx.owner &&
            ctx.inResolution(ctx.judgment.card),
          effect: (ctx) =>
            ctx.moveCards(
              [ctx.judgment!.card],
              { zone: "resolution" },
              { zone: "hand", owner: ctx.owner },
              "fx-judgment-claimed",
            ),
        },
      ],
    },
    {
      // optional: T8 contract lock-in for on-response-demanded / response
      // delegation. Owned by the ASKED responder; when a window demands a
      // fixture-tagged response ("fx-guard-demand") from this owner, they
      // may hand off to any OTHER alive player (a fixture has no
      // faction/role scoping — base-set's lord-guard narrows the guard pool
      // further). The sub-poll mirrors the shape lord-guard uses: accept
      // ctx.respond's own predicate, so it takes exactly what the outer
      // window would have; onPlayed calls ctx.respond.satisfy so the
      // delegated card counts as if the asked player had played it
      // themselves; onAllDeclined is a no-op — falling through re-asks the
      // owner normally (ResponseWindowFrame's own loop does that once the
      // demand firing concludes with nothing satisfied; no callback needed
      // here).
      id: "fx-guard",
      triggers: [
        {
          at: "on-response-demanded",
          forced: false,
          when: (ctx) =>
            ctx.respond?.demand === "fx-guard-demand" &&
            ctx.respond.to === ctx.owner &&
            ctx.alivePlayers().some((p) => p !== ctx.owner),
          effect: (ctx) => {
            const candidates = ctx.alivePlayers().filter((p) => p !== ctx.owner);
            ctx.openResponseWindow({
              responders: candidates,
              accept: ctx.respond!.accept,
              count: 1,
              prompt: "q.fx-guard-dodge",
              onPlayed: (_by, cards) => ctx.respond!.satisfy(cards),
              onAllDeclined: () => {},
            });
          },
        },
      ],
    },
    {
      // forced: fires on EVERY on-response-demanded seam, regardless of who
      // is being asked or what the demand tag is — a pure witness proving
      // the seam did or did not fire. T8 fixture rider: pins that a
      // dead/auto-skipped responder never reaches this seam at all (the
      // owner draws iff the seam actually fired for SOME ask in the window).
      id: "fx-demand-witness",
      triggers: [
        {
          at: "on-response-demanded",
          forced: true,
          when: (ctx) => ctx.respond !== undefined,
          effect: (ctx) => ctx.draw(ctx.owner, 1),
        },
      ],
    },
    {
      // forced: like fx-augur, but the verdict draw count depends on the
      // CURRENT judgment card's suit AS READ THROUGH ctx.effectiveSuit(owner,
      // card) rather than card.suit directly — 2 if that reads heart, 1
      // otherwise. Exists to prove ctx.effectiveSuit is reachable inside
      // onVerdict's calling context and reads with the JUDGING player as
      // owner (JudgmentPayload's documented contract), not the card's raw
      // suit or some other player.
      id: "fx-suit-judge",
      triggers: [
        {
          at: "after-card-played",
          forced: true,
          when: (ctx) => ctx.playedCard !== undefined && ctx.playedCard.player === ctx.owner,
          effect: (ctx) =>
            ctx.judge({
              reason: "judgment",
              onVerdict: (card) =>
                ctx.draw(ctx.owner, ctx.effectiveSuit(ctx.owner, card) === "heart" ? 2 : 1),
            }),
        },
      ],
    },
    {
      // forced: T13 contract lock-in for ctx.retargetPlay (the retarget
      // engine piece) — when the owner is the SOLE target of ANOTHER
      // player's play, redirect it to the other alive player (deterministic:
      // the first alive player who is neither the played card's own player
      // nor this owner). Base-set's attack-divert (the diverter — optional,
      // gated behind a cost pick and a target menu) is the real content
      // consumer; this fixture only proves the event/frame/resolve/replay
      // wiring in isolation, forced so no question is needed to exercise it.
      id: "fx-divert",
      triggers: [
        {
          at: "on-card-targeted",
          forced: true,
          when: (ctx) =>
            ctx.playedCard !== undefined &&
            ctx.playedCard.targets.length === 1 &&
            ctx.playedCard.targets[0] === ctx.owner &&
            ctx.playedCard.player !== ctx.owner &&
            ctx
              .alivePlayers()
              .some((p) => p !== ctx.owner && p !== ctx.playedCard!.player),
          effect: (ctx) => {
            const pc = ctx.playedCard!;
            const newTarget = ctx
              .alivePlayers()
              .find((p) => p !== ctx.owner && p !== pc.player)!;
            ctx.retargetPlay(pc.card.instanceId, ctx.owner, newTarget);
          },
        },
      ],
    },
  ],
  characters: [
    { id: "fx-vanilla", maxHp: 4, skills: [], faction: "fx-north" },
    { id: "fx-bear", maxHp: 4, skills: ["fx-tough"], faction: "fx-north" },
    { id: "fx-owl", maxHp: 3, skills: ["fx-alert"], faction: "fx-west" },
    { id: "fx-martyr", maxHp: 3, skills: ["fx-legacy"], faction: "fx-west" },
    { id: "fx-skittish", maxHp: 3, skills: ["fx-farsight"], faction: "fx-east" },
    { id: "fx-sentinel", maxHp: 4, skills: ["fx-echo"], faction: "fx-east" },
    { id: "fx-seer", maxHp: 4, skills: ["fx-augur"], faction: "fx-east" },
    {
      id: "fx-trickster", // both a suit-override modifier and a judge-triggering skill
      maxHp: 4,
      skills: ["fx-suit-swap", "fx-suit-judge"],
      faction: "fx-east",
    },
    {
      // T4/T5 rider coverage: carries the T5 suit-override alongside the
      // modify skill, so the same character proves both the modify-skill
      // contract and that a REPLACED judgment card still reads through the
      // judging player's suit-override modifier.
      id: "fx-swapper",
      maxHp: 4,
      skills: ["fx-suit-swap", "fx-judge-swap"],
      faction: "fx-east",
    },
    { id: "fx-claimer", maxHp: 4, skills: ["fx-judge-claim"], faction: "fx-north" },
    { id: "fx-witness", maxHp: 4, skills: ["fx-eyewitness"], faction: "fx-west" },
    // T8: response delegation fixtures — fx-guarded is the delegating
    // owner, fx-warden is the pure on-response-demanded witness
    { id: "fx-guarded", maxHp: 4, skills: ["fx-guard"], faction: "fx-north" },
    { id: "fx-warden", maxHp: 4, skills: ["fx-demand-witness"], faction: "fx-west" },
    // T13: retarget engine-piece fixture (fx-divert — see above)
    { id: "fx-diverted", maxHp: 4, skills: ["fx-divert"], faction: "fx-east" },
  ],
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
      onDeath: (ctx) => {
        const alive = ctx.state.players.filter((p) => p.alive);
        return alive.length === 1 ? { winners: [alive[0]!.id] } : null;
      },
    },
  ],
};

function negatable(ctx: EffectContext, effect: () => void): void {
  contested(ctx, effect, () => {});
}

// Each played negation swaps the two outcomes: the nested window now guards
// the negation itself, so its "all declined" means the negation stands.
// Odd negation count voids the effect, even count restores it.
// Stack note: each nesting level holds its spent window on the stack until
// the chain unwinds, so peak depth grows with chain length — size deep
// cancel wars against STACK_DEPTH_CAP (64).
function contested(
  ctx: EffectContext,
  resolve: () => void,
  negated: () => void,
): void {
  ctx.openResponseWindow({
    responders: ctx.alivePlayers(),
    accept: (c) => c.defId === "fx-nullify",
    prompt: "q.respond-nullify",
    onPlayed: () => contested(ctx, negated, resolve),
    onAllDeclined: resolve,
  });
}
