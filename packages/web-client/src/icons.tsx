const PATHS: Record<string, string[]> = {
  attack: ["M12 52 L46 18", "M40 12 L52 24", "M18 46 L10 54"],
  dodge: ["M22 10 C42 20 42 44 22 54", "M36 10 C56 20 56 44 36 54"],
  heal: ["M32 14 V50", "M14 32 H50"],
  "trick-negate": ["M32 6 L54 14 V32 C54 46 44 54 32 58 C20 54 10 46 10 32 V14 Z", "M22 32 L30 40 L44 24"],
  "draw-two": ["M12 14 H38 V52 H12 Z", "M26 10 H52 V48 H26 Z", "M39 22 V36", "M32 29 H46"],
  "forced-discard": ["M16 20 H48", "M22 20 V50 A4 4 0 0 0 26 54 H38 A4 4 0 0 0 42 50 V20", "M28 14 H36"],
  "card-theft": ["M14 14 H38 V50 H14 Z", "M38 32 H54", "M48 26 L54 32 L48 38"],
  duel: ["M14 50 L44 20", "M38 14 L50 26", "M50 50 L20 20", "M26 14 L14 26"],
  "mass-attack-melee": ["M10 52 L30 32", "M24 26 L36 38", "M28 52 L48 32", "M42 26 L54 38"],
  "mass-attack-ranged": ["M12 20 L52 44", "M44 46 L52 44 L50 36", "M12 36 L52 18", "M44 16 L52 18 L50 26"],
  "weapon-range-2": ["M10 54 L54 10", "M44 10 H54 V20"],
  "armor-black-guard": ["M32 6 L54 14 V32 C54 46 44 54 32 58 C20 54 10 46 10 32 V14 Z", "M24 28 H40 V38 H24 Z"],
  "mount-plus-one": ["M12 44 C18 28 30 22 44 24 L52 18 L54 28 C50 40 38 48 22 48 Z", "M44 10 V20", "M39 15 H49"],
  "mount-minus-one": ["M12 44 C18 28 30 22 44 24 L52 18 L54 28 C50 40 38 48 22 48 Z", "M39 13 H49"],
};

const FALLBACK = ["M16 10 H48 V54 H16 Z", "M24 22 H40", "M24 32 H40"];

export function CardIcon({ defId }: { defId: string }) {
  const paths = PATHS[defId] ?? FALLBACK;
  return (
    <svg viewBox="0 0 64 64" className="card-icon" aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
