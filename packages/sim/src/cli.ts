import { baseSet, CHARACTER } from "@opencards/base-set";
import { runBatch } from "./batch.js";

const arg = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return dflt;
  const v = Number(process.argv[i + 1]);
  if (!Number.isInteger(v) || v <= 0) {
    console.error(`invalid --${name}: ${process.argv[i + 1]}`);
    process.exit(2);
  }
  return v;
};

const games = arg("games", 500);
const baseSeed = arg("seed", 1);

const report = await runBatch({
  content: [baseSet],
  mode: "hidden-roles",
  characters: Object.values(CHARACTER),
  playerCounts: [4, 5, 6, 7, 8],
  games,
  baseSeed,
  turnCap: 200,
});

console.log(`completed ${report.completed}/${games}`);
console.log(
  `stats: avg-turns ${report.stats.avgTurns.toFixed(1)}, wins ` +
    ["leader", "rebel", "traitor"]
      .map((f) => `${f} ${report.stats.winsByFaction[f] ?? 0}`)
      .join(", "),
);
for (const f of report.failures) console.error(`seed ${f.seed}: ${f.error}`);
// completed must equal games: the gate must not pass green on zero work
process.exit(
  report.failures.length === 0 && report.completed === games ? 0 : 1,
);
