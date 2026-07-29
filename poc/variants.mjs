import { Linter } from "eslint";
import parser from "@typescript-eslint/parser";

import { baseline } from "./rules/baseline.mjs";
import { option1ImportMap } from "./rules/option1-import-map.mjs";
import { option2ScopeBinding } from "./rules/option2-scope-binding.mjs";
import { option3ReferenceTracker } from "./rules/option3-reference-tracker.mjs";

/**
 * The variants under comparison, in increasing order of import-awareness. Each
 * entry pairs a stable `id` (used as the rule name and table key) with its rule
 * object. `baseline` is the shipped name-selector strategy; the rest are the
 * plan's options.
 */
export const VARIANTS = [
  { id: "baseline", label: "Baseline (name selectors)", rule: baseline },
  { id: "option1", label: "Option 1 (import map)", rule: option1ImportMap },
  {
    id: "option2",
    label: "Option 2 (scope binding)",
    rule: option2ScopeBinding,
  },
  {
    id: "option3",
    label: "Option 3 (ReferenceTracker)",
    rule: option3ReferenceTracker,
  },
];

/**
 * Builds a flat ESLint config for a single variant. The parser and language
 * options are identical across variants so the only measured difference is the
 * rule's targeting strategy.
 */
function configFor(variant) {
  return {
    files: ["**/*.tsx"],
    languageOptions: {
      parser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        sourceType: "module",
      },
    },
    plugins: { poc: { rules: { [variant.id]: variant.rule } } },
    rules: { [`poc/${variant.id}`]: "error" },
  };
}

/**
 * Lints `code` with a single variant and returns its messages. A fresh `Linter`
 * per call keeps runs independent; callers that benchmark should reuse one via
 * {@link createLinter} to avoid construction noise.
 */
export function lintOnce(variant, code, filename = "file.tsx") {
  return new Linter().verify(code, configFor(variant), { filename });
}

/** Creates a reusable linter + a bound `verify` for one variant. */
export function createLinter(variant) {
  const linter = new Linter();
  const config = configFor(variant);

  return (code, filename = "file.tsx") =>
    linter.verify(code, config, { filename });
}
