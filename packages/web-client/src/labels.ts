export type LabelTable = Record<string, string>;

// Built-in English defaults. Plan A: cards carry no display names, so no
// card.<id>.name keys exist here — a language pack may add them (that is
// how Plan B renders through the same template).
export const EN: LabelTable = {
  // cards: short functional labels (wire option labels use these keys)
  "card.attack": "Attack",
  "card.dodge": "Dodge",
  "card.heal": "Heal",
  "card.trick-negate": "Negate",
  "card.draw-two": "Draw Two",
  "card.forced-discard": "Forced Discard",
  "card.card-theft": "Card Theft",
  "card.duel": "Duel",
  "card.mass-attack-melee": "Mass Attack (melee)",
  "card.mass-attack-ranged": "Mass Attack (ranged)",
  "card.weapon-range-2": "Ranged Weapon",
  "card.armor-black-guard": "Black-Guard Armor",
  "card.mount-plus-one": "Mount +1",
  "card.mount-minus-one": "Mount -1",
  // card rules text (card faces) — wording verified against base-set sources
  // (2026-07-15); re-verify when a mechanic changes
  "card.attack.text": "Deal 1 damage to one player in range. The target may dodge.",
  "card.dodge.text": "Cancel an attack targeting you.",
  "card.heal.text": "Restore 1 hp to yourself, or save a dying player.",
  "card.trick-negate.text": "Cancel a trick card's effect. May itself be negated.",
  "card.draw-two.text": "Draw two cards from the pile.",
  "card.forced-discard.text": "Any player discards a card from a zone you pick.",
  "card.card-theft.text": "Take a card from a player at distance 1.",
  "card.duel.text": "Alternate attacks with a player; whoever runs out first takes 1 damage.",
  "card.mass-attack-melee.text": "Every other player plays an attack or takes 1 damage.",
  "card.mass-attack-ranged.text": "Every other player plays a dodge or takes 1 damage.",
  "card.weapon-range-2.text": "Weapon. Your attacks reach distance 2.",
  "card.armor-black-guard.text": "Armor. Black-suited attacks cannot hit you.",
  "card.mount-plus-one.text": "Mount. Others reach you at +1 distance.",
  "card.mount-minus-one.text": "Mount. You reach others at -1 distance.",
  // skills: display name + offer prompt
  "skill.unlimited-attack": "Unlimited Attack",
  "skill.unlimited-attack.offer": "Use Unlimited Attack?",
  "skill.heal-on-damage-dealt": "Heal on Damage Dealt",
  "skill.heal-on-damage-dealt.offer": "Heal 1 for the damage you dealt?",
  "skill.draw-on-trick": "Draw on Trick",
  "skill.draw-on-trick.offer": "Draw a card for the trick you played?",
  "skill.unlimited-trick-range": "Unlimited Trick Range",
  "skill.unlimited-trick-range.offer": "Use Unlimited Trick Range?",
  "skill.double-response": "Double Response",
  "skill.double-response.offer": "Use Double Response?",
  "skill.damage-redirect": "Damage Redirect",
  "skill.damage-redirect.offer": "Spend a heart card to redirect this damage?",
  // spades-as-hearts is a pure data modifier (no trigger at all, like
  // rescue-boost/attack-toll below): it silently changes how the
  // deflector's spade cards are viewed and never asks anything, so it
  // carries no .offer key (see skills.ts's SKILL.spadesAsHearts)
  "skill.spades-as-hearts": "Spades as Hearts",
  "skill.skip-discard": "Skip Discard",
  "skill.skip-discard.offer": "Skip your discard phase?",
  "skill.claim-damage-card": "Claim Damage Card",
  "skill.claim-damage-card.offer": "Claim the card that damaged you?",
  "skill.claim-source-card": "Claim Source Card",
  "skill.claim-source-card.offer": "Take a card from the player who damaged you?",
  "skill.draw-two-distribute": "Draw Two, Distribute",
  "skill.draw-two-distribute.offer": "Draw two cards and distribute them?",
  "skill.distance-minus-one": "Distance -1",
  "skill.distance-minus-one.offer": "Use Distance -1?",
  "skill.black-guard": "Black Guard",
  "skill.black-guard.offer": "Use Black Guard?",
  "skill.replace-judgment": "Replace Judgment",
  "skill.replace-judgment.offer": "Replace the judgment card with one from your hand?",
  "skill.claim-judgment": "Claim Judgment",
  "skill.claim-judgment.offer": "Claim your judgment card?",
  "skill.judgment-no-dodge": "Judgment: No Dodge",
  "skill.judgment-no-dodge.offer": "Judge? A red verdict locks the target's dodge.",
  "skill.judged-retaliation": "Judged Retaliation",
  "skill.judged-retaliation.offer": "Judge the damage you just took?",
  "skill.draw-raid": "Draw Raid",
  "skill.draw-raid.offer": "Skip your draw and raid up to two players' hands instead?",
  "skill.draw-plus-one": "Draw +1",
  "skill.draw-plus-one.offer": "Draw an extra card?",
  "skill.lord-guard": "Lord Guard",
  "skill.lord-guard.offer": "Call your guards to dodge this for you?",
  // rescue-boost is a pure data modifier (no trigger at all): it is never
  // offered, so it carries no .offer key (see skills.ts's SKILL.rescueBoost)
  "skill.rescue-boost": "Rescue Boost",
  "skill.attack-divert": "Attack Divert",
  "skill.attack-divert.offer": "Discard a card to divert this attack to someone else?",
  // attack-toll is FORCED (like rescue-boost above, it carries no .offer
  // key): it never asks the idler anything — its choose prompt below asks
  // the ATTACKER instead (q.attack-toll)
  "skill.attack-toll": "Attack Toll",
  // characters and roles
  "char.berserker": "Berserker",
  "char.reaver": "Reaver",
  "char.artificer": "Artificer",
  "char.warlord": "Warlord",
  "char.deflector": "Deflector",
  "char.abstainer": "Abstainer",
  "char.usurper": "Usurper",
  "char.schemer": "Schemer",
  "char.prodigy": "Prodigy",
  "char.horseman": "Horseman",
  "char.avenger": "Avenger",
  "char.raider": "Raider",
  "char.admiral": "Admiral",
  "char.sovereign": "Sovereign",
  "char.diverter": "Diverter",
  "char.idler": "Idler",
  "role.leader": "Leader",
  "role.guardian": "Guardian",
  "role.rebel": "Rebel",
  "role.traitor": "Traitor",
  // prompts
  "q.play-or-pass": "Play a card or pass",
  "q.discard-to-limit": "Discard down to your hand limit",
  "q.duel-attack": "Duel: play an attack or take the damage",
  "q.rescue-dying": "A player is dying — play a heal?",
  "q.respond-dodge": "Play a dodge?",
  "q.respond-negate": "Play a negate?",
  "q.respond-attack": "Play an attack?",
  "q.activate-again": "Activate again?",
  "q.give-card": "Give a card",
  "q.pick-heart": "Pick a heart card to spend",
  "q.pick-transfer-target": "Pick who receives the damage",
  "q.pick-zone": "Pick a zone",
  "q.pick-replace-judgment": "Pick a hand card to replace the judgment",
  "q.judged-retaliation": "Discard two hand cards, or take 1 damage from the avenger?",
  "q.pick-discard": "Pick a hand card to discard",
  "q.pick-raid-target": "Pick a player to raid",
  "q.guard-dodge": "Play a dodge for the lord?",
  "q.pick-divert-cost": "Pick a card to discard and divert this attack",
  "q.pick-divert-target": "Pick who the attack transfers to",
  "q.attack-toll": "Pay a basic card, or this attack has no effect on the idler",
  "q.pick-toll-cost": "Pick a basic card to discard",
  // options and zones
  "opt.yes": "Yes",
  "opt.no": "No",
  "opt.pass": "Pass",
  "opt.discard-two": "Discard two cards",
  "opt.take-damage": "Take 1 damage",
  "opt.stop-raid": "Stop raiding",
  "opt.pay-toll": "Discard a basic card",
  "opt.void-toll": "Void the attack",
  "zone.hand": "Hand (random card)",
  // ui chrome
  "ui.player-name": "Your name",
  "ui.create": "Create room",
  "ui.join": "Join room",
  "ui.room-code": "Room code",
  "ui.seat-count": "Seats",
  "ui.lobby": "Lobby",
  "ui.start": "Start game",
  "ui.host": "host",
  "ui.seat": "seat",
  "ui.you": "you",
  "ui.bot": "bot",
  "ui.offline": "offline",
  "ui.acting": "acting",
  "ui.dead": "dead",
  "ui.hand": "hand",
  "ui.role": "role",
  "ui.waiting-for": "waiting for",
  "ui.resolving": "resolving",
  "ui.draw-pile": "draw",
  "ui.discard-pile": "discard",
  "ui.empty-hand": "empty",
  "ui.game-over": "Game over",
  "ui.winners": "Winners",
  "ui.leave": "Leave",
  "ui.connection-lost": "Connection lost.",
  "ui.superseded": "This session was resumed elsewhere.",
  "ui.crashed": "This room crashed. Start a new game.",
};

let active: LabelTable = { ...EN };
const warned = new Set<string>();

export function t(key: string): string {
  const v = active[key];
  if (v !== undefined) return v;
  // seat labels are per-player-id and cannot be enumerated statically; for
  // seat labels PromptBar resolves the character name itself and never
  // calls t() at all. This fallback is a safety net for other, non-view
  // contexts; it mirrors the raw-id display form the terminal client
  // prints directly (that client does not import this module).
  if (key.startsWith("seat.")) return key.slice("seat.".length);
  if (!warned.has(key)) {
    warned.add(key);
    console.warn(`missing label: ${key}`);
  }
  return key;
}

export function has(key: string): boolean {
  return active[key] !== undefined;
}

const NAME_SLOT = /^card\.[a-z0-9-]+\.name$/;

// Overlay a label pack (spec: string values only; unknown keys warned and
// ignored; card name slots are the one key family absent from EN that a
// pack may add). Returns warnings for the caller to log.
export function applyPack(data: unknown): string[] {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return ["label pack ignored: not a JSON object"];
  }
  const warnings: string[] = [];
  const next = { ...active };
  for (const [k, v] of Object.entries(data)) {
    if (typeof v !== "string") {
      warnings.push(`label pack: non-string value for ${k}`);
      continue;
    }
    if (EN[k] === undefined && !NAME_SLOT.test(k)) {
      warnings.push(`label pack: unknown key ${k}`);
      continue;
    }
    next[k] = v;
  }
  active = next;
  return warnings;
}

export function resetLabels(): void {
  active = { ...EN };
  warned.clear();
}

// Drop-in workaround (spec decision 6): fetch labels.json from our own
// origin; a 404 or unparsable body silently keeps built-in English. The
// designed pack loader is deliberately deferred — do not grow this.
export async function fetchPack(fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    const res = await fetchImpl("labels.json");
    if (!res.ok) return;
    const data: unknown = await res.json();
    for (const w of applyPack(data)) console.warn(w);
  } catch {
    /* absent or unparsable: built-in English applies */
  }
}
