import { performance } from "node:perf_hooks";

import { createLinter, VARIANTS } from "./variants.mjs";
import { generateCorpus, summarizeCorpus } from "./fixtures/generate.mjs";

/**
 * Benchmarks each variant's targeting strategy over a synthetic corpus. The
 * checking logic is shared (see `rules/shared.mjs`), so any timing delta is
 * attributable purely to _how_ each variant decides a node is Lingui.
 *
 * Two things are measured together on purpose:
 *
 * - Wall-clock time per variant (the maintainer's stated performance concern);
 * - Total violations reported (accuracy at scale — the baseline's name-only
 *   targeting both over- and under-counts, which the totals expose).
 */

/** Runs one variant over the whole corpus once, returning violations found. */
function lintCorpus(verify, corpus) {
  let violations = 0;

  for (const file of corpus) {
    violations += verify(file.code, file.filename).length;
  }

  return violations;
}

/** Median is more stable than mean against GC / scheduler jitter. */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Times all variants with their timed passes **interleaved** — one pass of each
 * variant per round. Running every iteration of one variant before the next
 * would let whichever runs first absorb JIT/GC warmup and bias the comparison;
 * interleaving amortises that cost fairly across all variants.
 *
 * Each variant gets its own reusable linter plus an unmeasured warm-up pass
 * (compile the rule, populate parser caches) so the timed rounds reflect
 * steady-state cost. Every variant sees the identical corpus, so parsing work
 * is constant and the only measured difference is targeting strategy.
 */
function benchmarkVariants(variants, corpus, iterations) {
  const state = variants.map((variant) => {
    const verify = createLinter(variant);

    return {
      variant,
      verify,
      // Warm up now; this pass is not timed. Also captures the violation count.
      violations: lintCorpus(verify, corpus),
      durations: [],
    };
  });

  for (let round = 0; round < iterations; round += 1) {
    for (const entry of state) {
      const start = performance.now();
      lintCorpus(entry.verify, corpus);
      entry.durations.push(performance.now() - start);
    }
  }

  return state.map((entry) => {
    const total = median(entry.durations);

    return {
      id: entry.variant.id,
      label: entry.variant.label,
      violations: entry.violations,
      totalMs: total,
      perFileMs: total / corpus.length,
    };
  });
}

/**
 * Runs the full benchmark. Every variant sees the identical corpus instance so
 * parsing work is constant across them.
 */
export function runBenchmark({
  fileCount = 400,
  iterations = 15,
  seed = 1,
  mix,
} = {}) {
  const corpus = generateCorpus({ fileCount, seed, mix });
  const results = benchmarkVariants(VARIANTS, corpus, iterations);

  return {
    corpus: { fileCount: corpus.length, mix: summarizeCorpus(corpus) },
    iterations,
    results,
  };
}

/** Pretty-prints a benchmark result set as an aligned table. */
export function printBenchmark({ corpus, iterations, results }) {
  const mix = Object.entries(corpus.mix)
    .map(([kind, count]) => `${kind}=${count}`)
    .join(", ");

  console.log("=== Benchmark ===\n");
  console.log(
    `Corpus: ${corpus.fileCount} files (${mix}) — median of ${iterations} iterations.\n`,
  );

  const baseline = results.find((result) => result.id === "baseline");

  const rows = results.map((result) => {
    const relative = baseline
      ? `${(result.totalMs / baseline.totalMs).toFixed(2)}x`
      : "—";

    return {
      variant: result.label,
      violations: String(result.violations),
      totalMs: result.totalMs.toFixed(1),
      perFileUs: (result.perFileMs * 1000).toFixed(1),
      relative,
    };
  });

  const headers = {
    variant: "variant",
    violations: "violations",
    totalMs: "total ms",
    perFileUs: "per file µs",
    relative: "vs baseline",
  };

  const widths = Object.fromEntries(
    Object.keys(headers).map((key) => [
      key,
      Math.max(headers[key].length, ...rows.map((row) => row[key].length)),
    ]),
  );

  const line = (row) =>
    Object.keys(headers)
      .map((key) => row[key].padEnd(widths[key]))
      .join("  ");

  console.log(line(headers));
  console.log(
    Object.keys(headers)
      .map((key) => "-".repeat(widths[key]))
      .join("  "),
  );

  for (const row of rows) {
    console.log(line(row));
  }

  console.log(
    "\nViolation totals differ because targeting differs: the baseline flags " +
      "non-Lingui\n`<Select>`/`t` (over-counts) yet misses aliased and namespaced " +
      "imports (under-counts).\nThe import-aware variants report the true count.",
  );
}

// Allow running this file directly: `node poc/benchmark.mjs [fileCount] [iterations]`.
if (import.meta.url === `file://${process.argv[1]}`) {
  const fileCount = Number(process.argv[2]) || 400;
  const iterations = Number(process.argv[3]) || 15;

  printBenchmark(runBenchmark({ fileCount, iterations }));
}
