import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { baseSet, CHARACTER } from "@opencards/base-set";
import { runBatch } from "./batch.js";
import { auditArtifact, formatReport, type AuditReport } from "./audit.js";

// exit codes: 0 audit ran and found no stranded cards; 1 audit ran and found
// defects; 2 usage error; 3 tool failure (unreadable file, bad JSON, version
// mismatch, diverged replay). finished=false is NOT a defect — truncated
// artifacts (e.g. from a StuckGameError) audit clean; the report says so.
if (process.argv[2] === "replay") {
  const file = process.argv[3];
  if (!file) {
    console.error("usage: pnpm sim replay <artifact.json>");
    process.exit(2);
  }
  // pnpm runs this script with CWD = packages/sim; resolve relative paths
  // from the invocation directory (INIT_CWD, set by pnpm) instead
  const path = isAbsolute(file) ? file : resolve(process.env.INIT_CWD ?? process.cwd(), file);
  let report: AuditReport;
  try {
    const artifact = JSON.parse(readFileSync(path, "utf8"));
    report = auditArtifact(artifact, [baseSet]);
  } catch (e) {
    console.error(`replay audit failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(3);
  }
  for (const line of formatReport(report)) console.log(line);
  // conservation stays in the gate as defense-in-depth (see audit.ts)
  process.exit(report.conservation.ok && report.stranded.length === 0 ? 0 : 1);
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
