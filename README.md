# `lingui/require-explicit-id` false positive on non-Lingui components

Minimal reproduction for a false positive in
[`eslint-plugin-lingui`](https://github.com/lingui/eslint-plugin)'s
`require-explicit-id` rule (introduced with the ICU-component check in
[#131](https://github.com/lingui/eslint-plugin/pull/131), released in `0.14.0`).

## The problem

`require-explicit-id` matches purely on the **JSX element name** (`Plural`,
`Select`, `SelectOrdinal`), with no check on the import binding. This produces
symmetric bugs:

1. **False positive** — any element *named* `Select` is flagged, even a plain UI
   dropdown (shadcn/ui, Radix, MUI, Ant Design, …) that has nothing to do with
   Lingui. `Select` is an extremely common component name, so this is disruptive.
2. **False negative** — a genuine Lingui ICU macro imported under an alias
   (`import { Select as I18nSelect }`) is silently ignored, because the JSX name
   as written (`I18nSelect`) no longer matches.

The ICU query matches on element name only, with no check on the import source:

```js
// helpers.ts
export const LinguiIcuComponentQuery =
  ':matches(JSXElement[openingElement.name.name=Plural], JSXElement[openingElement.name.name=SelectOrdinal], JSXElement[openingElement.name.name=Select])'
```

## Steps to reproduce

```sh
npm install
npm run lint
```

## Expected

[`src/example.tsx`](src/example.tsx) contains three cases; only the genuine,
canonically-named Lingui macro should be reported:

| Element | Source | Should report? |
| --- | --- | --- |
| `<Select>` (`ThemePicker`) | local UI component (`./ui/select`) | ❌ no |
| `<Plural>` (`ItemCount`) | `@lingui/react/macro` (canonical name) | ✅ yes |
| `<I18nSelect>` (`Greeting`) | `@lingui/react/macro` (`Select as I18nSelect`) | ✅ yes |

## Actual

```
src/example.tsx
  15:5   error  Lingui ICU component requires an explicit 'id' attribute  lingui/require-explicit-id
  27:10  error  Lingui ICU component requires an explicit 'id' attribute  lingui/require-explicit-id
```

- Line 15 is the **local UI `<Select>`** → reported (false positive).
- Line 27 is the genuine `<Plural>` → reported (correct).
- The aliased genuine `<I18nSelect>` → **not** reported (false negative).

The exact inversion — a non-Lingui `Select` reported while a real Lingui
`Select` is not — confirms the check is keyed on the element name rather than the
import.

## Notes

- `Plural` and `SelectOrdinal` are effectively Lingui-only names, but `Select`
  collides with mainstream UI libraries, so this over-matching is disruptive in
  practice.
- Prior art: the maintainer previously fixed the same class of over-matching for
  `text-restrictions` / `no-unlocalized-strings` in
  [#41](https://github.com/lingui/eslint-plugin/issues/41), agreeing that a rule
  should "only apply to strings that are 100% sure to be processed by lingui".
- A robust fix would gate the ICU-component check on the element being imported
  from a Lingui macro entry point (`@lingui/react/macro`, `@lingui/macro`),
  mirroring how import-aware matching is done elsewhere. This fixes both the
  false positive and the false negative at once. Four such strategies are
  implemented and measured in [`poc/`](poc/) — see
  [Fix strategies](#fix-strategies-proof-of-concept) below.

## Fix strategies (proof of concept)

The [`poc/`](poc/) directory contains four runnable, import-aware
reimplementations of `require-explicit-id`'s targeting, plus a correctness and
performance harness that compares them against a faithful reproduction of the
shipped rule. Everything is plain ESM run directly with `node` — no build step.

The key design decision: every variant shares the **same** violation-checking
logic (`poc/rules/shared.mjs`) — a verbatim port of the shipped rule's reporting
decisions for `<Trans>`, the ICU components, `t()/msg()/defineMessage()` calls,
and tagged templates. Only the **targeting** (how a node is recognised as
Lingui) differs between variants, so any accuracy or timing difference is
attributable purely to the strategy under test. The `baseline` variant
reproduces the shipped rule exactly — it reports the identical two errors on
[`src/example.tsx`](src/example.tsx) that `npm run lint` does.

| Variant | Strategy | File |
| --- | --- | --- |
| `baseline` | Name selectors only (= today's rule) | [`poc/rules/baseline.mjs`](poc/rules/baseline.mjs) |
| Option 1 | Import-map bookkeeping + early exit | [`poc/rules/option1-import-map.mjs`](poc/rules/option1-import-map.mjs) |
| Option 2 | Scope-manager binding resolution (1+2 hybrid) | [`poc/rules/option2-scope-binding.mjs`](poc/rules/option2-scope-binding.mjs) |
| Option 3 | `ReferenceTracker` from `@eslint-community/eslint-utils` | [`poc/rules/option3-reference-tracker.mjs`](poc/rules/option3-reference-tracker.mjs) |

### What each option handles

- **Option 1 — import map.** Records each Lingui import's local name → canonical
  name in one pass over the top-level imports, then matches use sites against
  that map. Catches aliases and rejects non-Lingui look-alikes. Enables an
  **early exit**: a file that imports nothing from Lingui registers no visitors
  at all, so most files in a typical codebase are skipped entirely. Misses local
  shadowing (a flat name map can't tell which binding is live) and namespace
  imports.
- **Option 2 — scope binding (recommended).** Uses Option 1's scan for the
  early-exit win and to seed candidate names, then confirms each candidate with
  the scope manager (`findVariable` → `ImportBinding` → Lingui source + canonical
  imported name). The scope tree is already built by the parser, so this
  additionally resolves **local shadowing** correctly. Misses only namespace
  member access.
- **Option 3 — ReferenceTracker.** Walks outward from the tracked module exports
  to every reference, following aliases, **namespace calls** (`macro.t(...)`),
  destructuring, and CJS `require`. The most thorough within a file; it's the
  approach used by `eslint-plugin-n`, `-vue`, and `-unicorn`.

> **Note on namespace JSX.** `<macro.Select>` (a namespace import used as a JSX
> element) is caught by _none_ of the options, including Option 3 —
> `ReferenceTracker` resolves `MemberExpression` but not `JSXMemberExpression`.
> Namespace **calls** (`macro.t(...)`) are caught by Option 3. This is documented
> honestly in the correctness cases rather than hidden.
>
> **Option 4 — type-aware resolution** is intentionally omitted. It's the only
> approach that sees through re-export/barrel files, but typed linting commonly
> makes lint runs 2–5× slower and forces every consumer to configure a TS
> project. A config option listing extra module specifiers (mirroring
> testing-library's `utils-module` setting) is the better trade-off for
> re-export wrappers.

### Correctness

```sh
npm run poc:correctness
```

Runs every variant over 12 discriminating cases with a documented ground truth,
and fails (exit 1) if any variant deviates from its documented behaviour. The
accuracy hierarchy is stable:

| Variant | Matched ground truth |
| --- | --- |
| Baseline (name selectors) | 6/12 (50%) |
| Option 1 (import map) | 10/12 (83%) |
| Option 2 (scope binding) | 11/12 (92%) |
| Option 3 (ReferenceTracker) | 12/12 (100%) |

The baseline's misses are exactly the two bug classes from this repro — the
non-Lingui `<Select>` false positive and the aliased `Select as I18nSelect`
false negative — plus local shadowing and namespace calls.

### Performance

```sh
npm run poc:benchmark          # realistic mix, 400 files
npm run poc                    # correctness + both benchmark scenarios
```

The benchmark lints a deterministic synthetic corpus (fixed seed, so runs are
reproducible), interleaving each variant's timed passes so JIT/GC warmup can't
bias whichever runs first. It reports median wall-clock time and total
violations per variant. Representative result on the realistic mix (absolute ms
vary by machine; the ratios and violation totals do not):

| Variant | Violations | vs baseline |
| --- | --- | --- |
| Baseline (name selectors) | 560 | 1.00× |
| Option 1 (import map) | 360 | ~0.99× |
| Option 2 (scope binding) | 360 | ~1.01× |
| Option 3 (ReferenceTracker) | 380 | ~0.99× |

Two takeaways:

1. **Timing is a wash.** Every import-aware variant lands within ~1% of the
   baseline. On the non-Lingui-heavy corpus (`npm run poc`), the early-exit path
   makes Options 1/2 marginally _faster_ than the baseline, which visits every
   `<Select>`/`t` everywhere. This directly addresses the maintainer's stated
   performance concern.
2. **Violation totals expose the baseline's inaccuracy.** The baseline
   over-counts (flagging non-Lingui `<Select>`/`t`) while under-counting
   (missing aliased/namespaced imports). The import-aware variants report the
   true count.

### Layout

```
poc/
├── rules/
│   ├── shared.mjs                    # modules, canonical names, shared id-check logic
│   ├── baseline.mjs                  # Option 0 — name selectors (= today's rule)
│   ├── option1-import-map.mjs        # Option 1 — import map + early exit
│   ├── option2-scope-binding.mjs     # Option 2 — scope binding (1+2 hybrid)
│   └── option3-reference-tracker.mjs # Option 3 — ReferenceTracker
├── fixtures/
│   ├── cases.mjs                     # 12 discriminating correctness cases
│   └── generate.mjs                  # deterministic corpus generator
├── variants.mjs                      # variant registry + flat-config lint helpers
├── correctness.mjs                   # asserts documented behaviour, exit 1 on regression
├── benchmark.mjs                     # interleaved timing + violation totals
└── run.mjs                           # correctness + both benchmark scenarios
```

## Environment

- `eslint-plugin-lingui`: `0.14.0`
- `eslint`: `^9`
- `@typescript-eslint/parser`: `^8`
- `@eslint-community/eslint-utils`: `^4` (used by the Option 2 & 3 POCs)
- Node: `>=18`
