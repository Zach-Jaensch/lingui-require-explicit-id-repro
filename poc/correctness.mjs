import { cases } from "./fixtures/cases.mjs";
import { lintOnce, VARIANTS } from "./variants.mjs";

/**
 * Runs every variant over every correctness case and reports, per variant:
 * whether it matched the ground truth, and whether it matched its documented
 * expectation. Returns a summary so `run.mjs` can print it alongside the
 * benchmark and set a non-zero exit code if any expectation regressed.
 */
export function runCorrectness({ log = console.log } = {}) {
  const perVariant = new Map(
    VARIANTS.map((variant) => [
      variant.id,
      { correct: 0, expected: 0, mismatches: [] },
    ]),
  );

  log("\n=== Correctness ===\n");
  log(
    "Ground truth = actual violations in the file. `!` marks a documented defect (count differs from truth).\n",
  );

  const header = ["case", "truth", ...VARIANTS.map((v) => v.id)];
  const rows = [];

  for (const testCase of cases) {
    const row = [truncate(testCase.name, 44), String(testCase.truth)];

    for (const variant of VARIANTS) {
      const actual = countViolations(variant, testCase.code);
      const expected = testCase.expect[variant.id];
      const stats = perVariant.get(variant.id);

      if (actual === testCase.truth) {
        stats.correct += 1;
      }

      if (actual === expected) {
        stats.expected += 1;
      } else {
        stats.mismatches.push({
          case: testCase.name,
          expected,
          actual,
        });
      }

      const flag = actual === testCase.truth ? " " : "!";
      row.push(`${actual}${flag}`);
    }

    rows.push(row);
  }

  log(renderTable(header, rows));

  log("\nAccuracy over cases (matched ground truth):");
  for (const variant of VARIANTS) {
    const stats = perVariant.get(variant.id);
    log(
      `  ${variant.label.padEnd(30)} ${stats.correct}/${cases.length}` +
        `  (${percent(stats.correct, cases.length)})`,
    );
  }

  const regressions = [];
  for (const variant of VARIANTS) {
    const stats = perVariant.get(variant.id);

    if (stats.expected !== cases.length) {
      regressions.push({ id: variant.id, mismatches: stats.mismatches });
    }
  }

  if (regressions.length > 0) {
    log("\nExpectation regressions (variant did not behave as documented):");
    for (const { id, mismatches } of regressions) {
      for (const mismatch of mismatches) {
        log(
          `  [${id}] ${mismatch.case}: expected ${mismatch.expected}, got ${mismatch.actual}`,
        );
      }
    }
  } else {
    log("\nAll variants behaved exactly as documented. ✔");
  }

  return { perVariant, regressions, total: cases.length };
}

/** Counts `require-explicit-id` violations a variant reports for `code`. */
function countViolations(variant, code) {
  const messages = lintOnce(variant, code);

  // A parse error (fatal) would corrupt the comparison; surface it loudly.
  const fatal = messages.find((message) => message.fatal);
  if (fatal) {
    throw new Error(
      `Fatal lint error for ${variant.id}: ${fatal.message} (line ${fatal.line})`,
    );
  }

  return messages.length;
}

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function percent(part, whole) {
  return `${Math.round((part / whole) * 100)}%`;
}

function renderTable(header, rows) {
  const widths = header.map((cell, index) =>
    Math.max(cell.length, ...rows.map((row) => row[index].length)),
  );

  const line = (cells) =>
    cells.map((cell, index) => cell.padEnd(widths[index])).join("  ");

  const separator = widths.map((width) => "-".repeat(width)).join("  ");

  return [line(header), separator, ...rows.map(line)].join("\n");
}

// Allow running this harness on its own: `node poc/correctness.mjs`.
if (import.meta.url === `file://${process.argv[1]}`) {
  const { regressions } = runCorrectness();
  process.exitCode = regressions.length > 0 ? 1 : 0;
}
