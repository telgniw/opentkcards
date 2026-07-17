import type { PlayerId, QuestionContext, SkillDef, TriggerContext } from "@opencards/engine";
import { BASIC_IDS, CARD, ROLE, SKILL, TRICK_IDS } from "./ids.js";
import { fromAnchor } from "./order.js";

export const skills: SkillDef[] = [
  {
    // gain the card that dealt the damage (still mid-resolution only). In a
    // duel the damaging card is the duel itself; attacks played inside it
    // are already discarded and unclaimable.
    id: SKILL.claimDamageCard,
    triggers: [
      {
        at: "after-damage-applied",
        forced: false,
        when: (ctx) =>
          ctx.damage !== undefined &&
          ctx.damage.target === ctx.owner &&
          ctx.damage.applied &&
          ctx.damage.card !== undefined &&
          ctx.inResolution(ctx.damage.card.instanceId),
        effect: (ctx) =>
          ctx.moveCards(
            [ctx.damage!.card!.instanceId],
            { zone: "resolution" },
            { zone: "hand", owner: ctx.owner },
            "claim-damage-card",
          ),
      },
    ],
  },
  {
    // take one card from the damage source: blind hand pick or exact
    // equipment pick; the card goes to hand. Once per damage event.
    id: SKILL.claimSourceCard,
    triggers: [
      {
        at: "after-damage-applied",
        forced: false,
        when: (ctx) =>
          ctx.damage !== undefined &&
          ctx.damage.target === ctx.owner &&
          ctx.damage.applied &&
          ctx.damage.source !== null &&
          ctx.damage.source !== ctx.owner &&
          (ctx.handOf(ctx.damage.source).length > 0 ||
            ctx.equipmentOf(ctx.damage.source).length > 0),
        effect: (ctx) => {
          const source = ctx.damage!.source!;
          const hand = ctx.handOf(source);
          const equipment = ctx.equipmentOf(source);
          const choices = [
            ...(hand.length > 0 ? [{ id: "hand", label: "zone.hand" }] : []),
            ...equipment.map((c) => ({ id: `equip:${c.instanceId}`, label: `card.${c.defId}` })),
          ];
          ctx.chooseOption(
            ctx.owner,
            "q.pick-zone",
            choices,
            (id) => {
              if (id === "hand") {
                const card = ctx.randomHandCard(source);
                if (card)
                  ctx.moveCards([card.instanceId], { zone: "hand", owner: source }, { zone: "hand", owner: ctx.owner }, "claim-source-card");
                return;
              }
              const instanceId = Number(id.slice("equip:".length));
              if (ctx.equipmentOf(source).some((c) => c.instanceId === instanceId))
                ctx.moveCards([instanceId], { zone: "equipment", owner: source }, { zone: "hand", owner: ctx.owner }, "claim-source-card");
            },
            { card: ctx.damage!.card, source: ctx.owner, targets: [source] },
          );
        },
      },
    ],
  },
  {
    // per POINT of damage: draw two, then give each drawn card to any player
    // (self included = keep). The engine offer covers point 1; points 2..n
    // re-offer through an explicit yes/no choice so each point stays
    // declinable, preserving the classic per-point activations.
    id: SKILL.drawTwoDistribute,
    triggers: [
      {
        at: "after-damage-applied",
        forced: false,
        when: (ctx) =>
          ctx.damage !== undefined && ctx.damage.target === ctx.owner && ctx.damage.applied,
        effect: (ctx) => activateDistribute(ctx, ctx.damage!.amount),
      },
    ],
  },
  {
    // discard a heart hand card to transfer the whole incoming damage to
    // another player (never self); after the transferred damage lands, the
    // receiver draws their lost hp (forced companion binding; fires only for
    // the owner who redirected, so a second deflector never draws for this
    // one's redirect).
    id: SKILL.damageRedirect,
    triggers: [
      {
        at: "before-damage-applied",
        forced: false,
        when: (ctx) =>
          ctx.damage !== undefined &&
          ctx.damage.target === ctx.owner &&
          ctx.damage.amount > 0 &&
          ctx.handOf(ctx.owner).some((c) => ctx.effectiveSuit(ctx.owner, c) === "heart") &&
          // defensive: with no receiver the transfer choice would have zero
          // options (currently unreachable — damage at self implies another
          // player exists — but a zero-option chooseOption is an engine error)
          ctx.alivePlayers().some((p) => p !== ctx.owner),
        effect: (ctx) => {
          const hearts = ctx.handOf(ctx.owner).filter(
            (c) => ctx.effectiveSuit(ctx.owner, c) === "heart",
          );
          ctx.chooseOption(
            ctx.owner,
            "q.pick-heart",
            hearts.map((c) => ({ id: `card:${c.instanceId}`, label: `card.${c.defId}` })),
            (cardId) => {
              const instanceId = Number(cardId.slice("card:".length));
              const receivers = fromAnchor(ctx.alivePlayers(), ctx.owner, true);
              ctx.chooseOption(
                ctx.owner,
                "q.pick-transfer-target",
                receivers.map((p) => ({ id: p, label: `seat.${p}` })),
                (target) => {
                  ctx.moveCards([instanceId], { zone: "hand", owner: ctx.owner }, { zone: "discard" }, "damage-redirect");
                  ctx.damage!.target = target;
                  ctx.damage!.redirected = { by: ctx.owner };
                },
                {
                  card: ctx.damage!.card,
                  source: ctx.damage!.source ?? undefined,
                  targets: [ctx.owner],
                  amount: ctx.damage!.amount,
                },
              );
            },
            {
              card: ctx.damage!.card,
              source: ctx.damage!.source ?? undefined,
              targets: [ctx.owner],
              amount: ctx.damage!.amount,
            },
          );
        },
      },
      {
        at: "after-damage-applied",
        forced: true,
        when: (ctx) =>
          ctx.damage !== undefined && ctx.damage.redirected?.by === ctx.owner && ctx.damage.applied,
        effect: (ctx) => {
          const receiver = ctx.damage!.target;
          if (!ctx.alivePlayers().includes(receiver)) return; // dead receiver draws nothing (classic ruling; prevents the corpse-hand card strand)
          const lost = ctx.maxHpOf(receiver) - ctx.hpOf(receiver);
          if (lost > 0) ctx.draw(receiver, lost);
        },
      },
    ],
  },
  // marker skills: no trigger, no modifier — content code checks them by id
  { id: SKILL.unlimitedAttack },
  { id: SKILL.doubleResponse },
  { id: SKILL.unlimitedTrickRange },
  // pure stat modifier
  { id: SKILL.distanceMinusOne, modifiers: { distanceToOthers: -1 } },
  // classic mechanic (forced/static): ALL of the owner's spade cards count as
  // heart cards wherever suit is read — hand cards (e.g. damage-redirect's
  // heart-fuel requirement), judgment cards when the owner is the JUDGING
  // player (JudgmentPayload's contract), and PLAYED cards when the owner is
  // the player who PLAYED them (black-guard reads the attacker's overrides,
  // not the wearer's — see equipment.ts). No trigger: pure modifier, applied
  // wherever content reads ctx.effectiveSuit.
  { id: SKILL.spadesAsHearts, modifiers: { suitOverride: { from: "spade", to: "heart" } } },
  {
    // heal 1 after dealing damage to a target within distance 1 (forced)
    id: SKILL.healOnDamageDealt,
    triggers: [
      {
        at: "after-damage-applied",
        forced: true,
        when: (ctx) =>
          ctx.damage?.source === ctx.owner &&
          ctx.damage.applied &&
          ctx.damage.target !== ctx.owner &&
          ctx.distance(ctx.owner, ctx.damage.target) <= 1 &&
          ctx.hpOf(ctx.owner) < ctx.maxHpOf(ctx.owner),
        effect: (ctx) => ctx.heal(ctx.owner, 1),
      },
    ],
  },
  {
    // draw 1 when using a trick, before it resolves (optional). The classic
    // condition is non-delayed tricks; this set has none — recorded so the
    // delayed-trick milestone keeps the gate.
    id: SKILL.drawOnTrick,
    triggers: [
      {
        at: "before-card-played",
        forced: false,
        when: (ctx) =>
          ctx.playedCard?.player === ctx.owner && TRICK_IDS.has(ctx.playedCard.card.defId),
        effect: (ctx) => ctx.draw(ctx.owner, 1),
      },
    ],
  },
  {
    // may skip the discard phase if no attack was used or played during the
    // owner's own play phase (uses AND reactive plays both count)
    id: SKILL.skipDiscard,
    triggers: [
      {
        at: "on-phase-start",
        forced: false,
        when: (ctx) =>
          ctx.phase?.id === "discard" &&
          ctx.phase.player === ctx.owner &&
          ctx.playsThisPlayPhase(ctx.owner, CARD.attack) === 0,
        effect: (ctx) => {
          ctx.phase!.skipped = true;
        },
      },
    ],
  },
  {
    // classic optional mechanic: before ANY player's judgment card takes
    // effect, the schemer may play a hand card to replace it. Owner
    // restriction is deliberately absent — this fires on every judgment in
    // the game, not just the schemer's own (contrast claim-judgment below).
    // On pick: the replaced card goes to discard, the picked hand card
    // becomes the new judgment card (ctx.judgment!.card reassigned — the
    // JudgmentPayload idiom JudgmentFrame re-resolves on every read), and it
    // inherits the same suit-read contract as any judgment card: read
    // through the JUDGING player's overrides, not the schemer's own (see
    // JudgmentPayload in ctx.ts).
    id: SKILL.replaceJudgment,
    triggers: [
      {
        at: "on-judgment-revealed",
        forced: false,
        when: (ctx) => ctx.judgment !== undefined && ctx.handOf(ctx.owner).length > 0,
        effect: (ctx) => {
          const judgment = ctx.judgment!;
          const hand = ctx.handOf(ctx.owner);
          ctx.chooseOption(
            ctx.owner,
            "q.pick-replace-judgment",
            hand.map((c) => ({ id: `card:${c.instanceId}`, label: `card.${c.defId}` })),
            (id) => {
              const instanceId = Number(id.slice("card:".length));
              // defensive: currently unreachable — nothing in the engine
              // today mutates a player's hand between a skill offer and its
              // answer (submit is the sole entry point); forward-compatible
              // guard should a future seam change that
              if (!ctx.handOf(ctx.owner).some((c) => c.instanceId === instanceId)) return;
              // defensive: currently unreachable — mirrors the guard above;
              // nothing yet moves the judgment card out of resolution
              // between this skill's offer and its answer, but skip the
              // replacement gracefully rather than emit a move against an
              // empty "from" zone if that ever changes
              if (!ctx.inResolution(judgment.card)) return;
              ctx.moveCards(
                [judgment.card],
                { zone: "resolution" },
                { zone: "discard" },
                "judgment-replaced",
              );
              ctx.moveCards(
                [instanceId],
                { zone: "hand", owner: ctx.owner },
                { zone: "resolution" },
                "judgment-replacement",
              );
              judgment.card = instanceId;
            },
            { card: ctx.resolutionCard(judgment.card), source: judgment.player },
          );
        },
      },
    ],
  },
  {
    // classic optional mechanic: after the PRODIGY'S OWN judgment card takes
    // effect, he may gain it — mirrors claimDamageCard's mid-resolution-only
    // guard (inResolution), but keyed off JudgmentPayload instead of
    // DamagePayload. Restricted to the owner's own judgment (contrast
    // replace-judgment above, which has no such restriction).
    //
    // Reachability note (T7): the only judgment PRODUCER in base-set so far
    // is judgment-no-dodge (horseman, below), whose judging player is always
    // ctx.self = the horseman himself — one character per player, so this
    // skill's own owner can never BE that judging player through base-set
    // content alone yet. It stays scenario-unreachable until a broader
    // producer lands (a future prodigy judgment, or another character
    // judging on the prodigy's behalf); the engine-level fixture coverage
    // (judgment.test.ts's fx-judge-claim) is the contract lock in the
    // meantime.
    id: SKILL.claimJudgment,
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
            "judgment-claimed",
          ),
      },
    ],
  },
  {
    // classic optional mechanic (horseman's second skill): after playing an
    // attack targeting exactly one player, the attacker (this skill's
    // owner — ctx.judge's judging player is always ctx.self, i.e. ctx.owner
    // here) may judge; a RED verdict (heart or diamond), read through the
    // ATTACKER's own suit-override since the attacker is the JUDGING
    // player, means the target cannot use dodge in response to THIS attack.
    // ctx.lockResponse marks that on the CardPlayFrame still mid-resolution
    // for this very play (see ctx.ts and basics.ts's attack resolve, which
    // checks the lock before opening its dodge window).
    id: SKILL.judgmentNoDodge,
    triggers: [
      {
        at: "on-card-targeted",
        forced: false,
        when: (ctx) =>
          ctx.playedCard !== undefined &&
          ctx.playedCard.player === ctx.owner &&
          ctx.playedCard.card.defId === CARD.attack &&
          ctx.playedCard.targets.length === 1 &&
          // defensive parity with black-guard's own before-card-played
          // check: if an earlier before-card-played trigger already voided
          // this attack, there is no dodge window left to lock — skip
          ctx.inResolution(ctx.playedCard.card.instanceId),
        effect: (ctx) => {
          const target = ctx.playedCard!.targets[0]!;
          ctx.judge({
            reason: "judgment",
            onVerdict: (card) => {
              const suit = ctx.effectiveSuit(ctx.owner, card);
              if (suit === "heart" || suit === "diamond") ctx.lockResponse(target);
            },
          });
        },
      },
    ],
  },
  {
    // classic optional mechanic (avenger): after the AVENGER's OWN owner
    // takes damage from a real source, he may judge (ctx.judge's judging
    // player is always ctx.self, i.e. ctx.owner here — same idiom as
    // judgment-no-dodge above). If the verdict is NOT a heart — read through
    // the AVENGER's own suit overrides, since he is the JUDGING player, per
    // JudgmentPayload's contract — the damage SOURCE (not the avenger) picks
    // one of two branches: discard two of their own hand cards, or take 1
    // damage sourced FROM the avenger.
    //
    // Sourceless damage (damage.source === null) has no path through any
    // base-set card today (see test/judgment-skills.test.ts's note by the
    // scenario suite) — the `source !== null` guard is forward-compatible
    // defense, same posture as claim-judgment's own documented
    // currently-unreachable guard elsewhere in this file.
    id: SKILL.judgedRetaliation,
    triggers: [
      {
        at: "after-damage-applied",
        forced: false,
        when: (ctx) =>
          ctx.damage !== undefined &&
          ctx.damage.target === ctx.owner &&
          ctx.damage.applied &&
          ctx.damage.source !== null &&
          ctx.alivePlayers().includes(ctx.damage.source),
        effect: (ctx) => {
          const source = ctx.damage!.source!;
          ctx.judge({
            reason: "judgment",
            onVerdict: (card) => {
              if (ctx.effectiveSuit(ctx.owner, card) === "heart") return; // red heart: no retaliation
              // Classic ruling: with fewer than two hand cards, the source
              // cannot pick the discard branch — it is simply never offered,
              // forcing the damage branch (still asked, so the source
              // confirms it explicitly rather than the engine auto-firing).
              const choices = [
                ...(ctx.handOf(source).length >= 2
                  ? [{ id: "discard", label: "opt.discard-two" }]
                  : []),
                { id: "damage", label: "opt.take-damage" },
              ];
              ctx.chooseOption(
                source,
                "q.judged-retaliation",
                choices,
                (id) => {
                  if (id === "discard") pickDiscards(ctx, source, 2);
                  // no explicit opts.source: ctx.self here is the AVENGER
                  // (ctx.owner) — dealDamage's default source is self, so
                  // this attributes the damage to him, not the source
                  else ctx.dealDamage(source, 1, {});
                },
                { source: ctx.owner, targets: [source] },
              );
            },
          });
        },
      },
    ],
  },
  {
    // classic optional mechanic (raider): at his OWN draw phase, skip the
    // normal draw entirely and instead take one blind hand card each from
    // up to two OTHER alive players who currently have hand cards — a
    // physical grab (randomHandCard), never a chosen card. Phase-skip
    // mechanism mirrors skip-discard above (ctx.phase!.skipped = true), just
    // keyed to the DRAW phase instead of discard. All-or-nothing once
    // accepted: the draw is skipped the moment the offer is taken, even if
    // the raider only ends up raiding one victim (see raidTargets below) —
    // there is exactly one skip decision, not a per-victim re-offer of the
    // skip itself (contrast draw-two-distribute's activateDistribute, which
    // re-offers across damage POINTS, not within one pick sequence).
    id: SKILL.drawRaid,
    triggers: [
      {
        at: "on-phase-start",
        forced: false,
        when: (ctx) =>
          ctx.phase?.id === "draw" &&
          ctx.phase.player === ctx.owner &&
          fromAnchor(ctx.alivePlayers(), ctx.owner, true).some(
            (p) => ctx.handOf(p).length > 0,
          ),
        effect: (ctx) => {
          ctx.phase!.skipped = true;
          raidTargets(ctx, [], 2);
        },
      },
    ],
  },
  {
    // classic optional mechanic (admiral), verified against the 2008 print:
    // during his OWN draw phase, he may draw one extra card. (A later rework
    // makes this forced; this milestone implements the classic optional.)
    //
    // Mechanism choice: the PhaseFrame payload (turn.ts) carries only
    // `{ id, player, skipped }` — no draw-count field to modify — so there
    // is no payload hook to bind. Instead the effect just draws directly:
    // `ctx.draw(ctx.owner, 1)`. Ordering consequence: on-phase-start fires
    // BEFORE the phase body (see turn.ts's PhaseFrame.proceed, "announce"
    // stage fires the trigger, then "body" stage runs `this.body()`), so an
    // accepted offer draws the bonus card FIRST, then the body's normal
    // `ctx.draw(p, 2)` (mode.ts) follows. Net count is the same either way
    // (order-indifferent for the classic rule); this is simply the order
    // the engine's phase machinery produces for the simplest correct
    // implementation.
    //
    // Skip-interaction note (mirrors draw-raid above): this effect is not
    // conditioned on `ctx.phase!.skipped` at all, so a hypothetical
    // character combining this with draw-raid would still draw the bonus
    // even if the raid's skip suppressed the normal 2-draw body — see the
    // composition-note test comment in test/skills-turn.test.ts for the
    // full reasoning. No base-set character carries both today.
    id: SKILL.drawPlusOne,
    triggers: [
      {
        at: "on-phase-start",
        forced: false,
        when: (ctx) => ctx.phase?.id === "draw" && ctx.phase.player === ctx.owner,
        effect: (ctx) => ctx.draw(ctx.owner, 1),
      },
    ],
  },
  {
    // Verified classic mechanic (usurper, LORD skill, optional): when the
    // usurper needs to play/use a dodge, he may call his guards — other
    // NORTH-faction characters may play a dodge treated as played by HIM.
    // Lord gating: the skill functions only while the usurper's player
    // holds the LEADER role (public information — mode.ts reveals the
    // leader's role at setup; ctx.roleOf is safe to read for a when-gate
    // regardless because `when` always runs for the OWNER, who already
    // knows their own role — see ctx.ts's EffectContext.roleOf).
    //
    // Bound to the engine's on-response-demanded seam (respond.ts/ctx.ts):
    // fires just before a ResponseWindowFrame is about to ask ITS OWNER,
    // carrying an opaque `demand` tag the demanding content sets (basics.ts's
    // attack sets "dodge" — this skill only ever applies to that one).
    // ctx.respond.to === ctx.owner mirrors every other single-player skill
    // in this file's owner restriction.
    //
    // Guard pool: north-faction others, clockwise from the lord (fromAnchor,
    // dropAnchor) — the classic calling order. The sub-poll mirrors the
    // outer window exactly: same accept predicate (ctx.respond.accept, so
    // it takes exactly what the outer window would have) and count 1 — a
    // count>1 outer demand (the warlord's double-dodge) re-fires this seam
    // once per still-needed card, so each demanded card is independently
    // delegatable. A volunteer's card leaves THEIR hand under a dedicated
    // "guard-response" reason (rather than the default "response"), so the
    // event log can tell a delegated contribution apart from the lord's own
    // play — see ctx.ts's ResponseWindowOptions.reason. On an accepted
    // contribution, ctx.respond.satisfy reports it to the outer window AS
    // THE LORD's own play (the attack's dodge handler keys onPlayed off WHO
    // WAS ASKED, never who paid). On all-decline — or if the lord never
    // takes this offer — the effect does nothing further: the outer
    // window's own ask loop falls through to asking the lord directly,
    // exactly as if this skill did not exist (no double-ask, no lost pass).
    //
    // Recursive case: a guard who is themselves under a lord's guard is not
    // possible today — exactly one leader exists, so a guard candidate can
    // never also satisfy this skill's own `when` for THEIR OWN demand seam;
    // the inner sub-poll also never sets `demand` at all, a second,
    // independent guard against recursion should that ever change.
    id: SKILL.lordGuard,
    triggers: [
      {
        at: "on-response-demanded",
        forced: false,
        when: (ctx) =>
          ctx.respond?.demand === "dodge" &&
          ctx.respond.to === ctx.owner &&
          ctx.roleOf(ctx.owner) === ROLE.leader &&
          fromAnchor(ctx.alivePlayers(), ctx.owner, true).some(
            (p) => ctx.factionOf(p) === "north",
          ),
        effect: (ctx) => {
          const guards = fromAnchor(ctx.alivePlayers(), ctx.owner, true).filter(
            (p) => ctx.factionOf(p) === "north",
          );
          ctx.openResponseWindow({
            responders: guards,
            accept: ctx.respond!.accept,
            count: 1,
            reason: "guard-response",
            prompt: "q.guard-dodge",
            onPlayed: (_by, cards) => ctx.respond!.satisfy(cards),
            onAllDeclined: () => {},
          });
        },
      },
    ],
  },
  {
    // Verified classic mechanic (sovereign, LORD skill): while the
    // sovereign's player holds the LEADER role, another EAST-faction
    // character's heal toward saving him from dying recovers +1 — that
    // contributor's rescue card counts 2 toward the deficit instead of 1.
    // His own heal is unaffected regardless of role (the engine's
    // rescueValue excludes self-contributions before consulting any
    // modifier — see damage.ts), and a non-east contributor's heal is
    // likewise unaffected.
    //
    // Pure StatModifiers data, no trigger binding at all: damage.ts's
    // rescueValue reads this directly off the DYING player's skills
    // whenever a RescueFrame contribution lands, gated on faction equality
    // (opaque — see CharacterDef.faction) and, via `gateRole`, on
    // roleOf(owner) — also opaque; ROLE.leader is just the specific string
    // this content module happens to use for its leader role, never
    // hardcoded engine-side. Being data rather than a trigger, this is
    // never asked (no skill-offer, no .offer label) — the same "never
    // asks" posture as any other FORCED mechanic, just expressed as an
    // always-consulted modifier instead of a forced trigger binding.
    id: SKILL.rescueBoost,
    modifiers: { rescueValueWithSameFaction: { bonus: 1, gateRole: ROLE.leader } },
  },
  {
    // Verified classic mechanic (diverter, optional): when she becomes the
    // SOLE target of ANOTHER player's attack, she may discard one of her
    // own cards — hand OR equipment, her choice — and transfer the attack
    // to another player within HER OWN attack range (never the attacker,
    // never herself). ctx.retargetPlay (ctx.ts) is the T13 engine piece
    // this skill is the first content consumer of.
    //
    // `when` gate mirrors judgment-no-dodge's defensive parity check
    // (ctx.inResolution): a before-card-played trigger may have already
    // voided this very attack (e.g. black-guard armor), in which case there
    // is nothing left to divert. The payable-cards check (hand OR equipment
    // non-empty) exists so the offer never leads to a zero-option pick —
    // she cannot invoke a discard-to-pay ability with nothing to discard.
    //
    // Legal-new-target reads: ctx.distance(ctx.owner, candidate) <=
    // ctx.attackRange(ctx.owner) — the DIVERTER's own reach, not the
    // attacker's — clockwise from her (fromAnchor, dropAnchor, so she is
    // never her own candidate), filtered to alive players minus the
    // attacker. Recomputed AFTER the payment (not cached from the `when`
    // check): discarding her OWN equipment can change her own distance/
    // range (a mount or weapon), so the candidate list must reflect
    // whatever she is left holding — mirrors raidTargets' own
    // recompute-fresh rationale, below. If that leaves nothing (she spent
    // her own reach away), the divert quietly fizzles rather than asking a
    // zero-option question — the same defensive posture as
    // pickTargetCard/raidTargets' own empty-candidate early returns.
    //
    // Pick shape (effect): an EXACT pick over her OWN hand AND equipment —
    // unlike tricks.ts's pickTargetCard, which picks BLIND from an
    // OPPONENT's hand (she cannot see it) plus exact equipment options; here
    // every one of her own cards, hand or equipment alike, gets its own
    // named option (mirrors replace-judgment's hand pick, just extended
    // with equipment). Then a second pick, ChooseFrame over the legal new
    // targets; on a choice, ctx.retargetPlay hands the play to the new
    // target.
    id: SKILL.attackDivert,
    triggers: [
      {
        at: "on-card-targeted",
        forced: false,
        when: (ctx) => {
          const pc = ctx.playedCard;
          if (
            pc === undefined ||
            pc.card.defId !== CARD.attack ||
            pc.targets.length !== 1 ||
            pc.targets[0] !== ctx.owner ||
            pc.player === ctx.owner ||
            !ctx.inResolution(pc.card.instanceId) ||
            (ctx.handOf(ctx.owner).length === 0 && ctx.equipmentOf(ctx.owner).length === 0)
          )
            return false;
          return divertCandidates(ctx, pc.player).length > 0;
        },
        effect: (ctx) => {
          const pc = ctx.playedCard!;
          const attacker = pc.player;
          const cardId = pc.card.instanceId;
          const context: QuestionContext = { card: pc.card, source: attacker, targets: [ctx.owner] };
          pickOwnCard(ctx, context, (from, instanceId) => {
            ctx.moveCards([instanceId], from, { zone: "discard" }, "attack-divert-cost");
            const candidates = divertCandidates(ctx, attacker);
            if (candidates.length === 0) return; // spent her own reach away: fizzle
            ctx.chooseOption(
              ctx.owner,
              "q.pick-divert-target",
              candidates.map((p) => ({ id: p, label: `seat.${p}` })),
              (target) => ctx.retargetPlay(cardId, ctx.owner, target),
              context,
            );
          });
        },
      },
    ],
  },
  {
    // Verified classic mechanic (idler, FORCED): when the idler becomes the
    // target of an attack, the ATTACKER chooses — discard one BASIC hand
    // card (kind === "basic": attack/dodge/heal; see ids.ts's BASIC_IDS), or
    // the attack has no effect on the idler at all. FORCED means this skill
    // itself is never offered as a yes/no skill-offer (see triggers.ts:
    // forced fires its effect immediately) — but the effect always confronts
    // the ATTACKER with the pay-or-void pick below, never the idler.
    //
    // `when` mirrors judgment-no-dodge/attack-divert's own on-card-targeted
    // gates: single target === this owner, played by someone else, and the
    // play still mid-resolution (ctx.inResolution — the T7 voided-play
    // guard: an earlier before-card-played trigger, e.g. black-guard armor,
    // may already have cancelled this very attack, in which case there is
    // nothing left to toll).
    //
    // Auto-void with no basic hand cards: rather than a hollow single-option
    // "void" question, the effect cancels outright — mirrors attack-divert's
    // own payable-cards guard (never asking a zero-option pick), just
    // expressed as a direct cancel instead of skipping the offer entirely
    // (this skill has no separate offer to skip: FORCED skips straight to
    // the effect, so "no offer" and "auto-cancel" are the same code path
    // here).
    //
    // Void mechanism: same armor-void idiom as equipment.ts's blackGuardSkill
    // (moveCards the attack card out of resolution into discard) but fired
    // from on-card-targeted instead of before-card-played — later in the
    // same play's lifecycle, but CardPlayFrame's "resolve" stage (play.ts)
    // re-checks resolution membership fresh regardless of WHEN the card
    // left, so the same cancel mechanism works unchanged from either seam.
    // Per-target semantics note: this cancels the WHOLE play, correct only
    // because base-set's attack is always single-target; a future
    // multi-target attack would need a per-target cancel instead (this
    // skill's `when` already restricts to pc.targets.length === 1, so that
    // gap cannot bite until such a card exists).
    //
    // Chain note (T13, attack-divert): an attack diverted TO the idler mid-
    // resolution does NOT re-fire this skill — on-card-targeted fires
    // exactly once per play, and `when` reads the ORIGINAL captured targets
    // array (CardPlayFrame.retarget reassigns a NEW array rather than
    // mutating in place; see play.ts's doc comment on retarget). No special
    // handling needed here: it falls out of the engine's existing
    // single-firing contract, the same one attack-divert's own chain-ruling
    // test already pins.
    id: SKILL.attackToll,
    triggers: [
      {
        at: "on-card-targeted",
        forced: true,
        when: (ctx) => {
          const pc = ctx.playedCard;
          return (
            pc !== undefined &&
            pc.card.defId === CARD.attack &&
            pc.targets.length === 1 &&
            pc.targets[0] === ctx.owner &&
            pc.player !== ctx.owner &&
            ctx.inResolution(pc.card.instanceId)
          );
        },
        effect: (ctx) => {
          const pc = ctx.playedCard!;
          const attacker = pc.player;
          const cardId = pc.card.instanceId;
          // defensive: currently unreachable — nothing in the engine today
          // mutates resolution between this trigger's own `when` check and
          // either callback below firing (submit is the sole entry point,
          // same posture as replace-judgment's own re-checks above) — kept
          // as forward-compatible defense should a future seam change that
          const voidAttack = () => {
            if (!ctx.inResolution(cardId)) return;
            ctx.moveCards([cardId], { zone: "resolution" }, { zone: "discard" }, "attack-toll-void");
          };
          const basics = ctx.handOf(attacker).filter((c) => BASIC_IDS.has(c.defId));
          if (basics.length === 0) {
            voidAttack();
            return;
          }
          const context: QuestionContext = { card: pc.card, source: attacker, targets: [ctx.owner] };
          ctx.chooseOption(
            attacker,
            "q.attack-toll",
            [
              { id: "pay", label: "opt.pay-toll" },
              { id: "void", label: "opt.void-toll" },
            ],
            (id) => {
              if (id === "void") {
                voidAttack();
                return;
              }
              ctx.chooseOption(
                attacker,
                "q.pick-toll-cost",
                basics.map((c) => ({ id: `card:${c.instanceId}`, label: `card.${c.defId}` })),
                (cardIdStr) => {
                  const instanceId = Number(cardIdStr.slice("card:".length));
                  // defensive: currently unreachable — mirrors the guard
                  // above; nothing yet moves the attacker's hand between
                  // this offer and its answer
                  if (!ctx.handOf(attacker).some((c) => c.instanceId === instanceId)) return;
                  ctx.moveCards(
                    [instanceId],
                    { zone: "hand", owner: attacker },
                    { zone: "discard" },
                    "attack-toll-cost",
                  );
                },
                context,
              );
            },
            context,
          );
        },
      },
    ],
  },
];

// Legal new targets for the diverter's own retarget: alive players clockwise
// from her (fromAnchor, dropAnchor — she is never her own candidate), minus
// the attacker, filtered to HER OWN attack range (see SKILL.attackDivert's
// doc above for why it's her range, not the attacker's).
function divertCandidates(ctx: TriggerContext, attacker: PlayerId): PlayerId[] {
  return fromAnchor(ctx.alivePlayers(), ctx.owner, true).filter(
    (p) => p !== attacker && ctx.distance(ctx.owner, p) <= ctx.attackRange(ctx.owner),
  );
}

// Exact pick over the diverter's OWN hand and equipment (unlike
// pickTargetCard in tricks.ts, which picks blind from an OPPONENT's hand —
// she can see her own cards, so every one gets its own option, hand and
// equipment alike). `cb` receives the picked card's zone (for the caller's
// moveCards) and its instanceId.
function pickOwnCard(
  ctx: TriggerContext,
  context: QuestionContext,
  cb: (from: { zone: "hand" | "equipment"; owner: PlayerId }, instanceId: number) => void,
): void {
  const hand = ctx.handOf(ctx.owner);
  const equipment = ctx.equipmentOf(ctx.owner);
  const choices = [
    ...hand.map((c) => ({ id: `card:${c.instanceId}`, label: `card.${c.defId}` })),
    ...equipment.map((c) => ({ id: `card:${c.instanceId}`, label: `card.${c.defId}` })),
  ];
  ctx.chooseOption(
    ctx.owner,
    "q.pick-divert-cost",
    choices,
    (id) => {
      const instanceId = Number(id.slice("card:".length));
      const from: { zone: "hand" | "equipment"; owner: PlayerId } = hand.some(
        (c) => c.instanceId === instanceId,
      )
        ? { zone: "hand", owner: ctx.owner }
        : { zone: "equipment", owner: ctx.owner };
      cb(from, instanceId);
    },
    context,
  );
}

// Sequential target picks, mirroring distributePoint's give-one-then-the-
// other recursion below (skills.ts): the FIRST pick is mandatory — the
// binding's own `when` already proved at least one candidate exists — and
// carries no bail-out option. The SECOND pick is optional: its choice list
// carries a literal "stop" entry alongside whatever candidate(s) remain,
// the raid's own stand-in for giveOne's self-target "keep" no-op (there is
// no sensible "raid self", so a dedicated stop id fills that role instead).
// Candidates are recomputed fresh at every step — via fromAnchor's
// clockwise-from-owner order, filtered to current hand-carriers minus
// whoever is already picked — rather than cached from the initial when
// check, because the first steal can empty a victim's hand and this list
// must reflect that. When recomputed candidates are empty (the lone
// candidate was just picked, or exhausted the "up to two" cap), the
// function returns without asking anything further: the classic "up to
// two" cap on `remaining`, and the natural depletion of who still has
// cards, meet at the same early-return.
function raidTargets(ctx: TriggerContext, picked: PlayerId[], remaining: number): void {
  if (remaining <= 0) return;
  const candidates = fromAnchor(ctx.alivePlayers(), ctx.owner, true).filter(
    (p) => !picked.includes(p) && ctx.handOf(p).length > 0,
  );
  if (candidates.length === 0) return;
  const choices = candidates.map((p) => ({ id: p, label: `seat.${p}` }));
  // the stop affordance only ever appears on the SECOND pick (picked.length
  // > 0): the first pick is mandatory once the skip is accepted
  const options = picked.length > 0 ? [...choices, { id: "stop", label: "opt.stop-raid" }] : choices;
  ctx.chooseOption(ctx.owner, "q.pick-raid-target", options, (id) => {
    if (id === "stop") return;
    const card = ctx.randomHandCard(id);
    if (card)
      ctx.moveCards([card.instanceId], { zone: "hand", owner: id }, { zone: "hand", owner: ctx.owner }, "raid");
    raidTargets(ctx, [...picked, id], remaining - 1);
  });
}

// `remaining` sequential picks: the SOURCE sees their own hand (unlike
// claim-source-card's blind pick from an OPPONENT's hand) and names exactly
// which cards to discard, one at a time — mirrors distributePoint's
// recursive give-one-then-the-other shape below, adapted to a discard
// instead of a hand-to-hand transfer. The forced-branch guard in this
// skill's effect only offers "discard" with >=2 hand cards to start, so the
// empty-hand defensive check below is currently unreachable — kept as
// forward-compatible defense should that guard's threshold ever change.
function pickDiscards(ctx: TriggerContext, source: PlayerId, remaining: number): void {
  if (remaining <= 0) return;
  const hand = ctx.handOf(source);
  if (hand.length === 0) return;
  ctx.chooseOption(
    source,
    "q.pick-discard",
    hand.map((c) => ({ id: `card:${c.instanceId}`, label: `card.${c.defId}` })),
    (id) => {
      const instanceId = Number(id.slice("card:".length));
      ctx.moveCards(
        [instanceId],
        { zone: "hand", owner: source },
        { zone: "discard" },
        "judged-retaliation-discard",
      );
      pickDiscards(ctx, source, remaining - 1);
    },
    { source: ctx.owner, targets: [source] },
  );
}

function activateDistribute(ctx: TriggerContext, points: number): void {
  if (points <= 0) return;
  distributePoint(ctx, () => {
    if (points > 1)
      ctx.chooseOption(
        ctx.owner,
        "q.activate-again",
        [{ id: "yes", label: "opt.yes" }, { id: "no", label: "opt.no" }],
        (id) => { if (id === "yes") activateDistribute(ctx, points - 1); },
      );
  });
}

function distributePoint(ctx: TriggerContext, done: () => void): void {
  // guard on the ACTUAL drawn count: a draw fizzles with both piles empty,
  // so the tail delta (draws append to hand) may hold fewer than 2 cards
  const before = ctx.handOf(ctx.owner).length;
  ctx.draw(ctx.owner, 2);
  const drawn = ctx.handOf(ctx.owner).slice(before).map((c) => c.instanceId);
  const giveOne = (instanceId: number | undefined, next: () => void) => {
    if (instanceId === undefined) return next(); // card never arrived: skip
    ctx.chooseOption(
      ctx.owner,
      "q.give-card",
      fromAnchor(ctx.alivePlayers(), ctx.owner).map((p) => ({ id: p, label: `seat.${p}` })),
      (to) => {
        if (to !== ctx.owner)
          ctx.moveCards([instanceId], { zone: "hand", owner: ctx.owner }, { zone: "hand", owner: to }, "distribute");
        next();
      },
    );
  };
  giveOne(drawn[0], () => giveOne(drawn[1], done));
}
