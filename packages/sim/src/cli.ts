import { readFileSync } from "node:fs";
import { baseSet, CHARACTER } from "@opencards/base-set";
import { runBatch } from "./batch.js";
import { auditArtifact, formatReport } from "./audit.js";

if (process.argv[2] === "replay") {
  const file = process.argv[3];
  if (!file) {
    console.error("usage: pnpm sim replay <artifact.json>");
    process.exit(2);
  }
  const artifact = JSON.parse(readFileSync(file, "utf8"));
  const report = auditArtifact(artifact, [baseSet]);
  for (const line of formatReport(report)) console.log(line);
  process.exit(report.finished && report.conservation.ok && report.stranded.length === 0 ? 0 : 1);
}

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
