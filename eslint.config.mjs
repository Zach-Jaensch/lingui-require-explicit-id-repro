import tsParser from "@typescript-eslint/parser";
import lingui from "eslint-plugin-lingui";

// Enable only `lingui/require-explicit-id` so the reproduction is isolated to
// the rule under test.
export default [
  {
    files: ["**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        sourceType: "module",
      },
    },
    plugins: { lingui },
    rules: {
      "lingui/require-explicit-id": "error",
    },
  },
];
