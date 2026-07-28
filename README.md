# `lingui/require-explicit-id` false positive on non-Lingui components

Minimal reproduction for a false positive in
[`eslint-plugin-lingui`](https://github.com/lingui/eslint-plugin)'s
`require-explicit-id` rule (introduced with the ICU-component check in
[#131](https://github.com/lingui/eslint-plugin/pull/131), released in `0.14.0`).

## The problem

`require-explicit-id` reports **any** JSX element literally named `Select`,
`Plural`, or `SelectOrdinal` as a "Lingui ICU component", regardless of where it
is imported from. Because `Select` is an extremely common UI component name
(shadcn/ui, Radix, MUI, Ant Design, etc.), the rule fires on ordinary dropdowns
that have nothing to do with Lingui.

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

No errors. [`src/example.tsx`](src/example.tsx) uses a local `<Select>` UI
component ([`src/ui/select.tsx`](src/ui/select.tsx)) that is not imported from
any `@lingui/*/macro` package, so `require-explicit-id` should not apply.

## Actual

```
src/example.tsx
  14:5  error  Lingui ICU component requires an explicit 'id' attribute  lingui/require-explicit-id
```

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
  mirroring how import-aware matching is done elsewhere.

## Environment

- `eslint-plugin-lingui`: `0.14.0`
- `eslint`: `^9`
- `@typescript-eslint/parser`: `^8`
- Node: `>=18`
