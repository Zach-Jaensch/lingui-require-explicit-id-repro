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
  false positive and the false negative at once.

## Environment

- `eslint-plugin-lingui`: `0.14.0`
- `eslint`: `^9`
- `@typescript-eslint/parser`: `^8`
- Node: `>=18`
