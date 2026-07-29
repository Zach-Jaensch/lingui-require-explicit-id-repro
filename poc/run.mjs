import { runCorrectness } from "./correctness.mjs";
import { printBenchmark, runBenchmark } from "./benchmark.mjs";
import { NON_LINGUI_HEAVY_MIX } from "./fixtures/generate.mjs";

/**
 * Full POC run: correctness first (does each variant flag the right nodes?),
 * then performance (what does that accuracy cost?). Two benchmark scenarios are
 * shown — a realistic MFE mix, and a non-Lingui-heavy corpus that isolates the
 * early-exit path the plan highlights.
 *
 * Exits non-zero if any variant deviates from its documented behaviour so this
 * can gate CI if the POC graduates into a real rule.
 */
function main() {
  const { regressions } = runCorrectness();

  console.log("");
  printBenchmark(runBenchmark({ fileCount: 400, iterations: 15 }));

  console.log("\n--- Early-exit scenario (mostly non-Lingui files) ---\n");
  printBenchmark(
    runBenchmark({ fileCount: 400, iterations: 15, mix: NON_LINGUI_HEAVY_MIX }),
  );

  if (regressions.length > 0) {
    process.exitCode = 1;
  }
}

main();
