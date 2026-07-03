import { fixtures } from "../../engine/test/fixtures.js";
import { runBatch } from "./batch.js";

const arg = (name: string, dflt: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : dflt;
};

const games = arg("games", 500);
const baseSeed = arg("seed", 1);

const report = await runBatch({
  content: [fixtures],
  mode: "fx-mode",
  characters: ["fx-vanilla", "fx-bear", "fx-owl", "fx-martyr"],
  playerCounts: [2, 3, 4, 5, 6, 7, 8],
  games,
  baseSeed,
  turnCap: 200,
});

console.log(`completed ${report.completed}/${games}`);
for (const f of report.failures) console.error(`seed ${f.seed}: ${f.error}`);
process.exit(report.failures.length === 0 ? 0 : 1);
